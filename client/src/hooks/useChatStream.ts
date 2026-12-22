import type { ActiveChatRun, SseEvent } from '@everyone-agent/shared'
import type { ChatAttachment, ChatConversation, ChatMessage } from '@/types/chat'
import { computed, reactive } from 'vue'
import { getActiveChatRun, stopChatRun } from '@/api/chat'
import { truncateConversationMessages } from '@/api/conversation'
import { useChatStore } from '@/stores/chat'
import { ApiRequestError } from '@/utils/request'
import { streamSseRequest } from '@/utils/stream'

/** 断线自动重连最大尝试次数 */
const MAX_RECONNECT_ATTEMPTS = 3
/** 指数退避初始等待时间（毫秒）：1s -> 2s -> 4s */
const INITIAL_RECONNECT_DELAY_MS = 1000

export interface ReconnectState {
  attempt: number
  maxAttempts: number
}

interface ConversationStreamController {
  conversationId: string
  runId: string | null
  lastEventId: string | null
  abortController: AbortController
  reconnectTimer: ReturnType<typeof setTimeout> | null
  stoppedByUser: boolean
  detached: boolean
}

type InitialStreamRequest
  = | { kind: 'new', body: Record<string, unknown> }
    | { kind: 'resume', runId: string }

// 按会话维度独立管理的流控制器表（切换会话不中断后台流）
const controllers = new Map<string, ConversationStreamController>()
// 正在检测并接续服务端活跃任务的会话集合（防重入）
const resumingConversationIds = new Set<string>()
// 响应式状态集合：驱动当前会话流状态、侧边栏运行态指示、后台完成红点与重连提示
const streamingConversationIds = reactive(new Set<string>())
const unreadCompletedIds = reactive(new Set<string>())
const reconnectingMap = reactive(new Map<string, ReconnectState>())

function createLocalMessageId(): string {
  return `local_msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

/** 可响应中止信号的退避等待 */
function waitWithAbort(delayMs: number, ctrl: ConversationStreamController): Promise<void> {
  return new Promise((resolve) => {
    if (ctrl.abortController.signal.aborted) {
      resolve()
      return
    }

    const onAbort = () => {
      if (ctrl.reconnectTimer) {
        clearTimeout(ctrl.reconnectTimer)
        ctrl.reconnectTimer = null
      }
      resolve()
    }

    ctrl.abortController.signal.addEventListener('abort', onAbort, { once: true })
    ctrl.reconnectTimer = setTimeout(() => {
      ctrl.reconnectTimer = null
      ctrl.abortController.signal.removeEventListener('abort', onAbort)
      resolve()
    }, delayMs)
  })
}

/**
 * 多会话并发流式生命周期 Hook：
 * 1. 基于 Map<conversationId, Controller> 按会话独立托管流连接，切换会话后台继续接收
 * 2. 配合后端 Redis Streams 实现指数退避断线重连（携带 Last-Event-ID 补帧）
 * 3. F5 刷新进入 /c/:id 时查询活跃任务并无缝接续吐字
 * 4. 后台会话生成完成后标记未读红点，点击进入自动清除
 */
export function useChatStream() {
  const chatStore = useChatStore()

  /** 当前激活会话是否正在流式生成 */
  const isStreaming = computed<boolean>(() => {
    const activeId = chatStore.activeConversationId
    return activeId !== null && streamingConversationIds.has(activeId)
  })

  /** 当前激活会话的断线重连状态（无重连时为 null） */
  const activeReconnectState = computed<ReconnectState | null>(() => {
    const activeId = chatStore.activeConversationId
    if (!activeId) {
      return null
    }
    return reconnectingMap.get(activeId) ?? null
  })

  function isConversationStreaming(conversationId: string): boolean {
    return streamingConversationIds.has(conversationId)
  }

  function hasUnreadCompletion(conversationId: string): boolean {
    return unreadCompletedIds.has(conversationId)
  }

  function clearUnreadCompletion(conversationId: string): void {
    unreadCompletedIds.delete(conversationId)
  }

  /** 将控制器与响应式状态键从临时会话 ID 迁移到服务端真实会话 ID */
  function migrateConversationKey(
    ctrl: ConversationStreamController,
    oldId: string,
    newId: string,
  ): void {
    controllers.delete(oldId)
    controllers.set(newId, ctrl)
    ctrl.conversationId = newId

    if (streamingConversationIds.has(oldId)) {
      streamingConversationIds.delete(oldId)
      streamingConversationIds.add(newId)
    }

    const reconnect = reconnectingMap.get(oldId)
    if (reconnect) {
      reconnectingMap.delete(oldId)
      reconnectingMap.set(newId, reconnect)
    }

    chatStore.replaceConversationId(oldId, newId)
  }

  /** 显式停止指定会话的生成任务（默认停止当前激活会话，同时通知后端中止后台任务） */
  function stopGeneration(conversationId = chatStore.activeConversationId): void {
    if (!conversationId) {
      return
    }
    const ctrl = controllers.get(conversationId)
    if (!ctrl) {
      return
    }

    ctrl.stoppedByUser = true
    if (ctrl.reconnectTimer) {
      clearTimeout(ctrl.reconnectTimer)
      ctrl.reconnectTimer = null
    }
    ctrl.abortController.abort()

    if (ctrl.runId) {
      void stopChatRun(ctrl.runId).catch(() => undefined)
    }

    const conv = chatStore.conversations.find(c => c.id === conversationId)
    const lastMsg = conv?.messages[conv.messages.length - 1]
    if (lastMsg && lastMsg.role === 'assistant') {
      lastMsg.isStreaming = false
      if (lastMsg.toolCalls) {
        lastMsg.toolCalls.forEach((t) => {
          if (t.status === 'running') {
            t.status = 'done'
          }
        })
      }
    }

    controllers.delete(conversationId)
    streamingConversationIds.delete(conversationId)
    reconnectingMap.delete(conversationId)
  }

  /** 仅断开前端全部流订阅（如页面卸载），不通知后端中止，便于刷新后无缝接续 */
  function detachAllStreams(): void {
    for (const [conversationId, ctrl] of controllers.entries()) {
      ctrl.detached = true
      if (ctrl.reconnectTimer) {
        clearTimeout(ctrl.reconnectTimer)
        ctrl.reconnectTimer = null
      }
      ctrl.abortController.abort()
      streamingConversationIds.delete(conversationId)
      reconnectingMap.delete(conversationId)
    }
    controllers.clear()
  }

  /** 停止全部会话流（用于退出登录清空工作区） */
  function stopAllGenerations(): void {
    const ids = [
      ...controllers.keys(),
    ]
    for (const id of ids) {
      stopGeneration(id)
    }
    unreadCompletedIds.clear()
  }

  /**
   * 统一流式消费与指数退避重连循环：
   * - 首次使用 POST /api/chat/stream（新提问）或 GET /api/chat/runs/:runId/stream（刷新接续）
   * - 网络抖动或连接意外断开时携带 Last-Event-ID 按 1s/2s/4s 自动补帧重连
   */
  async function consumeStreamWithReconnect(params: {
    conversation: ChatConversation
    targetUserMsg?: ChatMessage
    targetMsg: ChatMessage
    initialRequest: InitialStreamRequest
  }): Promise<void> {
    const { conversation, targetUserMsg, targetMsg, initialRequest } = params

    const ctrl: ConversationStreamController = {
      conversationId: conversation.id,
      runId: initialRequest.kind === 'resume'
        ? initialRequest.runId
        : null,
      lastEventId: null,
      abortController: new AbortController(),
      reconnectTimer: null,
      stoppedByUser: false,
      detached: false,
    }

    controllers.set(conversation.id, ctrl)
    streamingConversationIds.add(conversation.id)
    unreadCompletedIds.delete(conversation.id)

    let sawTerminalEvent = false
    let reconnectAttempt = 0
    let isFirstAttempt = true

    const handleEvent = (event: SseEvent, eventId?: string) => {
      if (eventId) {
        ctrl.lastEventId = eventId
      }

      // 只要重新收到服务端事件帧，立即清零重连状态
      if (reconnectAttempt > 0 || reconnectingMap.has(ctrl.conversationId)) {
        reconnectAttempt = 0
        reconnectingMap.delete(ctrl.conversationId)
      }

      if (event.type === 'meta') {
        ctrl.runId = event.runId
        if (conversation.id !== event.conversationId) {
          migrateConversationKey(ctrl, conversation.id, event.conversationId)
        }
        // 用服务端真实落库 ID 替换本地临时 ID，保证反馈、编辑重发与重新生成立即可用
        if (targetUserMsg) {
          targetUserMsg.id = event.userMessageId
        }
        targetMsg.id = event.messageId
      }
      else if (event.type === 'reasoning_delta') {
        targetMsg.reasoning += event.chunk
      }
      else if (event.type === 'reasoning_done') {
        targetMsg.reasoningDurationMs = event.durationMs
      }
      else if (event.type === 'tool_start') {
        const exists = targetMsg.toolCalls?.some(t => t.id === event.toolCallId)
        if (!exists) {
          targetMsg.toolCalls!.push({
            id: event.toolCallId,
            name: event.name,
            status: 'running',
            summary: event.label,
          })
        }
      }
      else if (event.type === 'tool_end') {
        const call = targetMsg.toolCalls?.find(t => t.id === event.toolCallId)
        if (call) {
          call.status = event.status
          if (event.summary) {
            call.summary = event.summary
          }
        }
      }
      else if (event.type === 'token') {
        targetMsg.content += event.chunk
      }
      else if (event.type === 'error') {
        sawTerminalEvent = true
        targetMsg.content = targetMsg.content || `**请求错误**：${event.message}`
        targetMsg.isStreaming = false
      }
      else if (event.type === 'done') {
        sawTerminalEvent = true
        targetMsg.isStreaming = false
      }
    }

    try {
      while (!ctrl.stoppedByUser && !ctrl.detached) {
        let attemptError: unknown = null

        try {
          if (isFirstAttempt && initialRequest.kind === 'new') {
            isFirstAttempt = false
            await streamSseRequest({
              url: '/api/chat/stream',
              method: 'POST',
              body: initialRequest.body,
              signal: ctrl.abortController.signal,
              onEvent: handleEvent,
            })
          }
          else {
            isFirstAttempt = false
            await streamSseRequest({
              url: `/api/chat/runs/${encodeURIComponent(ctrl.runId!)}/stream`,
              method: 'GET',
              signal: ctrl.abortController.signal,
              lastEventId: ctrl.lastEventId ?? undefined,
              onEvent: handleEvent,
            })
          }
        }
        catch (err) {
          attemptError = err
        }

        if (sawTerminalEvent || ctrl.stoppedByUser || ctrl.detached) {
          break
        }

        // 4xx 业务/鉴权错误不可通过重连恢复，直接暴露错误文案
        if (attemptError instanceof ApiRequestError && attemptError.status >= 400 && attemptError.status < 500) {
          targetMsg.content = targetMsg.content || `**请求失败**：${attemptError.message}`
          break
        }

        // 尚未收到 meta 中的 runId，说明任务未能建立，直接结束
        if (!ctrl.runId) {
          const reason = attemptError instanceof Error
            ? attemptError.message
            : '生成回复时发生错误，请稍后重试。'
          targetMsg.content = targetMsg.content || `**请求失败**：${reason}`
          break
        }

        reconnectAttempt += 1
        if (reconnectAttempt > MAX_RECONNECT_ATTEMPTS) {
          targetMsg.content = targetMsg.content || '**网络连接中断**：自动重连多次失败，请刷新页面查看最新结果。'
          break
        }

        reconnectingMap.set(ctrl.conversationId, {
          attempt: reconnectAttempt,
          maxAttempts: MAX_RECONNECT_ATTEMPTS,
        })

        const delayMs = INITIAL_RECONNECT_DELAY_MS * (2 ** (reconnectAttempt - 1))
        await waitWithAbort(delayMs, ctrl)
      }
    }
    finally {
      targetMsg.isStreaming = false
      conversation.updatedAt = Date.now()

      if (ctrl.reconnectTimer) {
        clearTimeout(ctrl.reconnectTimer)
        ctrl.reconnectTimer = null
      }

      if (controllers.get(ctrl.conversationId) === ctrl) {
        controllers.delete(ctrl.conversationId)
        streamingConversationIds.delete(ctrl.conversationId)
        reconnectingMap.delete(ctrl.conversationId)
      }

      // 后台会话自然完成后，若用户正在看其他会话，在侧边栏点亮完成提示红点
      if (
        sawTerminalEvent
        && !ctrl.stoppedByUser
        && !ctrl.detached
        && chatStore.activeConversationId !== ctrl.conversationId
      ) {
        unreadCompletedIds.add(ctrl.conversationId)
      }
    }
  }

  async function runAssistantStream(
    conversation: ChatConversation,
    targetUserMsg: ChatMessage,
    prompt: string,
    attachments: ChatAttachment[] = [],
    isNewConversation = false,
  ): Promise<void> {
    const assistantMessage: ChatMessage = {
      id: createLocalMessageId(),
      role: 'assistant',
      content: '',
      reasoning: '',
      toolCalls: [],
      feedback: null,
      createdAt: Date.now(),
      isStreaming: true,
    }

    conversation.messages.push(assistantMessage)
    conversation.updatedAt = Date.now()
    const targetMsg = conversation.messages[conversation.messages.length - 1]!

    const conversationId = isNewConversation || conversation.id.startsWith('temp_')
      ? undefined
      : conversation.id

    const body: Record<string, unknown> = {
      content: prompt,
      attachments,
    }
    if (conversationId) {
      body.conversationId = conversationId
    }

    await consumeStreamWithReconnect({
      conversation,
      targetUserMsg,
      targetMsg,
      initialRequest: { kind: 'new', body },
    })
  }

  /** 接续服务端仍在运行中的后台任务（F5 刷新后回放全部帧并实时续接） */
  async function attachToActiveRun(
    conversation: ChatConversation,
    activeRun: ActiveChatRun,
  ): Promise<void> {
    if (controllers.has(conversation.id)) {
      return
    }

    const assistantMessage: ChatMessage = {
      id: activeRun.assistantMessageId,
      role: 'assistant',
      content: '',
      reasoning: '',
      toolCalls: [],
      feedback: null,
      createdAt: activeRun.startedAt,
      isStreaming: true,
    }

    conversation.messages.push(assistantMessage)
    const targetMsg = conversation.messages[conversation.messages.length - 1]!

    await consumeStreamWithReconnect({
      conversation,
      targetMsg,
      initialRequest: { kind: 'resume', runId: activeRun.runId },
    })
  }

  /**
   * 切换或进入会话，并检测服务端是否有正在运行的后台任务：
   * - 若本页已有该会话的后台流，直接切换视图无缝查看
   * - 若为 F5 刷新后重新进入，先查 active-run 再拉历史消息，有活跃任务则立即接流吐字
   */
  async function selectAndResumeConversation(conversationId: string): Promise<void> {
    clearUnreadCompletion(conversationId)

    if (controllers.has(conversationId)) {
      await chatStore.selectConversation(conversationId)
      return
    }

    if (resumingConversationIds.has(conversationId)) {
      await chatStore.selectConversation(conversationId)
      return
    }

    resumingConversationIds.add(conversationId)
    try {
      const activeRun = await getActiveChatRun(conversationId).catch(() => null)
      await chatStore.selectConversation(conversationId)

      if (!activeRun || activeRun.status !== 'running') {
        return
      }

      const conv = chatStore.conversations.find(c => c.id === conversationId)
      if (!conv || controllers.has(conversationId)) {
        return
      }

      // 若拉取历史消息期间后台任务刚好落库完成，直接展示完整历史，避免重复渲染
      if (conv.messages.some(m => m.id === activeRun.assistantMessageId)) {
        return
      }

      void attachToActiveRun(conv, activeRun)
    }
    finally {
      resumingConversationIds.delete(conversationId)
    }
  }

  async function sendMessage(
    rawContent: string,
    attachments: ChatAttachment[] = [],
  ): Promise<void> {
    const content = rawContent.trim()
    if (!content && attachments.length === 0) {
      return
    }

    let isNewConversation = false
    let conversation = chatStore.activeConversation
    if (conversation && controllers.has(conversation.id)) {
      return
    }

    if (!conversation) {
      isNewConversation = true
      const titleSource = content || attachments[0]?.name || '新对话'
      conversation = chatStore.createTempConversation(titleSource)
    }

    const userMessage: ChatMessage = {
      id: createLocalMessageId(),
      role: 'user',
      content,
      attachments: attachments.length > 0
        ? attachments
        : undefined,
      createdAt: Date.now(),
    }

    conversation.messages.push(userMessage)
    conversation.updatedAt = Date.now()
    const targetUserMsg = conversation.messages[conversation.messages.length - 1]!

    await runAssistantStream(
      conversation,
      targetUserMsg,
      content || `分析附件：${attachments.map(a => a.name).join(', ')}`,
      attachments,
      isNewConversation,
    )
  }

  async function regenerateMessage(assistantMessageId: string): Promise<void> {
    const conv = chatStore.activeConversation
    if (!conv || controllers.has(conv.id)) {
      return
    }

    const idx = conv.messages.findIndex(m => m.id === assistantMessageId)
    if (idx === -1) {
      return
    }

    let userIdx = -1
    for (let i = idx - 1; i >= 0; i--) {
      if (conv.messages[i]?.role === 'user') {
        userIdx = i
        break
      }
    }
    if (userIdx === -1) {
      return
    }

    const userMsg = conv.messages[userIdx]!
    const prompt = userMsg.content
    const attachments = userMsg.attachments ?? []
    if (!prompt && attachments.length === 0) {
      return
    }

    // 先让后端同步截断数据库消息并回滚 LangGraph 检查点，再截断本地状态并重发
    if (!conv.id.startsWith('temp_') && !userMsg.id.startsWith('local_')) {
      await truncateConversationMessages(conv.id, userMsg.id)
    }

    conv.messages.splice(userIdx)
    await sendMessage(prompt, attachments)
  }

  async function editUserMessageAndResend(
    messageId: string,
    newContent: string,
  ): Promise<void> {
    const trimmed = newContent.trim()
    const conv = chatStore.activeConversation
    if (!trimmed || !conv || controllers.has(conv.id)) {
      return
    }

    const idx = conv.messages.findIndex(m => m.id === messageId)
    if (idx === -1) {
      return
    }

    const target = conv.messages[idx]!
    const attachments = target.attachments ?? []

    // 先让后端从被编辑的消息起向后截断并回滚 LangGraph 检查点，避免刷新后出现旧历史
    if (!conv.id.startsWith('temp_') && !messageId.startsWith('local_')) {
      await truncateConversationMessages(conv.id, messageId)
    }

    conv.messages.splice(idx)
    await sendMessage(trimmed, attachments)
  }

  return {
    isStreaming,
    activeReconnectState,
    isConversationStreaming,
    hasUnreadCompletion,
    clearUnreadCompletion,
    selectAndResumeConversation,
    sendMessage,
    stopGeneration,
    detachAllStreams,
    stopAllGenerations,
    regenerateMessage,
    editUserMessageAndResend,
  }
}
