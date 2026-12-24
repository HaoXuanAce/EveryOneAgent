import type { ActiveChatRun, SseEvent } from '@everyone-agent/shared'
import type { ChatAttachment, ChatConversation, ChatMessage } from '@/types/chat'
import { computed, reactive } from 'vue'
import { getActiveChatRun, stopChatRun } from '@/api/chat'
import { truncateConversationMessages } from '@/api/conversation'
import { useChatStore } from '@/stores/chat'
import { ApiRequestError } from '@/utils/error'
import { streamSseRequest } from '@/utils/stream'

// ============================================================================
// 1. 常量与类型定义
// ============================================================================

/** 断线自动重连最大尝试次数 */
const MAX_RECONNECT_ATTEMPTS = 3
/** 指数退避初始等待时间（毫秒）：第 1/2/3 次分别等待 1s -> 2s -> 4s */
const INITIAL_RECONNECT_DELAY_MS = 1000

/** 断线重连进度状态（用于页面顶部重连提示条展示） */
export interface ReconnectState {
  /** 当前正在进行的重连次数（从 1 开始） */
  attempt: number
  /** 允许的最大重连次数上限 */
  maxAttempts: number
}

/** 单个会话对应的流式连接控制器，负责管理该会话的请求、合批缓冲与重连生命周期 */
interface ConversationStreamController {
  /** 所属会话 ID（新对话初始为 temp_conv_*，收到首包 meta 后迁移为服务端真实 ID） */
  conversationId: string
  /** 服务端生成的运行任务 ID（用于主动停止任务及断线补帧重连，收到 meta 前为 null） */
  runId: string | null
  /** 最近一次收到的 SSE 事件 ID（重连时通过 Last-Event-ID 请求头传给后端做增量补帧） */
  lastEventId: string | null
  /** 中止控制器：用于中断当前 SSE fetch 连接以及退避等待定时器 */
  abortController: AbortController
  /** 断线重连退避等待的定时器句柄，中止或清理时需及时清除 */
  reconnectTimer: ReturnType<typeof setTimeout> | null
  /** 非响应式正文缓冲区：高频 token 先累加在此，再按 60fps 合批刷入响应式消息避免逐帧重绘 */
  pendingContent: string
  /** 非响应式思考过程缓冲区：reasoning_delta 同样按 rAF 合批刷入响应式消息 */
  pendingReasoning: string
  /** 当前已排期的 requestAnimationFrame 句柄（非 null 表示本帧已预约刷入） */
  rafId: number | null
  /** 立即将缓冲区中尚未上屏的正文与思考内容写入目标消息，并取消待执行的 rAF */
  flushPending: () => void
  /** 是否由用户主动点击停止（为 true 时不再自动重连，也不点亮后台完成红点） */
  stoppedByUser: boolean
  /** 是否由前端主动断开订阅如页面卸载（仅断前端连接不中止后端，刷新后可无缝续接） */
  detached: boolean
}

/** 首次建立 SSE 流连接的请求描述：新发起提问 或 刷新后接续运行中任务 */
type InitialStreamRequest
  = | { kind: 'new', body: Record<string, unknown> }
    | { kind: 'resume', runId: string }

/** 启动统一流式消费循环所需的上下文参数 */
interface ConsumeStreamParams {
  /** 当前流所属的会话对象 */
  conversation: ChatConversation
  /** 本轮发送的用户消息对象（刷新续接场景无此字段，收到 meta 后回填服务端真实 ID） */
  targetUserMsg?: ChatMessage
  /** 正在接收流式内容的助手占位消息对象 */
  targetMsg: ChatMessage
  /** 首次建立 SSE 连接的请求类型（新提问 POST 或 续接任务 GET） */
  initialRequest: InitialStreamRequest
}

/** 单条 SSE 事件分发所需的上下文 */
interface SseEventContext {
  /** 当前会话流控制器 */
  ctrl: ConversationStreamController
  /** 当前会话对象 */
  conversation: ChatConversation
  /** 本轮用户消息对象（若存在则同步回填真实 ID） */
  targetUserMsg?: ChatMessage
  /** 当前流式写入的助手消息对象 */
  targetMsg: ChatMessage
  /** 预约下一帧 rAF 刷新缓冲区的调度函数 */
  scheduleFlush: () => void
}

// ============================================================================
// 2. 模块级共享状态（多个组件调用 useChatStream 时共享同一套多会话流状态）
// ============================================================================

/** 按会话 ID 独立管理的活跃流控制器表（切换会话时后台流保持运行不中断） */
const controllers = new Map<string, ConversationStreamController>()
/** 正在向服务端查询并接续活跃任务的会话 ID 集合（防止快速重复点击同一会话引发重入） */
const resumingConversationIds = new Set<string>()
/** 正在流式生成中的会话 ID 集合（响应式：驱动停止按钮与侧边栏运行态动画） */
const streamingConversationIds = reactive(new Set<string>())
/** 后台会话生成完成后尚未被用户查看的会话 ID 集合（响应式：驱动侧边栏未读红点） */
const unreadCompletedIds = reactive(new Set<string>())
/** 按会话 ID 记录的断线重连状态表（响应式：驱动顶部重连提示条） */
const reconnectingMap = reactive(new Map<string, ReconnectState>())

// ============================================================================
// 3. 底层纯工具与控制器辅助函数
// ============================================================================

/** 生成本地临时消息 ID（收到服务端 meta 后会被替换为数据库真实 ID） */
function createLocalMessageId(): string {
  return `local_msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

/** 创建一条处于流式输出状态的助手占位消息 */
function createAssistantPlaceholder(id: string, createdAt: number): ChatMessage {
  return {
    id,
    role: 'assistant',
    content: '',
    reasoning: '',
    toolCalls: [],
    feedback: null,
    createdAt,
    isStreaming: true,
  }
}

/** 清理控制器上尚未触发的断线重连定时器 */
function clearReconnectTimer(ctrl: ConversationStreamController): void {
  if (ctrl.reconnectTimer) {
    clearTimeout(ctrl.reconnectTimer)
    ctrl.reconnectTimer = null
  }
}

/**
 * 创建会话流控制器，并绑定 rAF 60fps 合批刷入机制：
 * - 高频 token / reasoning_delta 先写入纯 JS 字符串缓冲
 * - 每帧最多触发一次响应式属性更新，避免逐字符重渲染 Markdown
 */
function createStreamController(
  conversationId: string,
  initialRunId: string | null,
  targetMsg: ChatMessage,
): { ctrl: ConversationStreamController, scheduleFlush: () => void } {
  const ctrl: ConversationStreamController = {
    conversationId,
    runId: initialRunId,
    lastEventId: null,
    abortController: new AbortController(),
    reconnectTimer: null,
    pendingContent: '',
    pendingReasoning: '',
    rafId: null,
    flushPending: () => {},
    stoppedByUser: false,
    detached: false,
  }

  /** 将缓冲区中累积的思考内容与正文一次性刷入响应式消息对象 */
  const flushPending = () => {
    if (ctrl.rafId !== null) {
      cancelAnimationFrame(ctrl.rafId)
      ctrl.rafId = null
    }
    if (ctrl.pendingReasoning) {
      targetMsg.reasoning += ctrl.pendingReasoning
      ctrl.pendingReasoning = ''
    }
    if (ctrl.pendingContent) {
      targetMsg.content += ctrl.pendingContent
      ctrl.pendingContent = ''
    }
  }

  ctrl.flushPending = flushPending

  /** 预约在下一动画帧执行刷入；若本帧已排期则直接复用 */
  const scheduleFlush = () => {
    if (ctrl.rafId !== null) {
      return
    }
    ctrl.rafId = requestAnimationFrame(() => {
      ctrl.rafId = null
      flushPending()
    })
  }

  return { ctrl, scheduleFlush }
}

/** 可响应 AbortSignal 的指数退避等待：外部中止时会立即清理定时器并结束等待 */
function waitWithAbort(delayMs: number, ctrl: ConversationStreamController): Promise<void> {
  return new Promise((resolve) => {
    if (ctrl.abortController.signal.aborted) {
      resolve()
      return
    }

    const onAbort = () => {
      clearReconnectTimer(ctrl)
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

/** 发起单次 SSE 流请求（首次新提问走 POST，刷新续接或断线补帧走 GET），异常时返回错误对象 */
async function executeStreamAttempt(params: {
  ctrl: ConversationStreamController
  initialRequest: InitialStreamRequest
  isFirstAttempt: boolean
  onEvent: (event: SseEvent, eventId?: string) => void
}): Promise<unknown> {
  const { ctrl, initialRequest, isFirstAttempt, onEvent } = params
  try {
    if (isFirstAttempt && initialRequest.kind === 'new') {
      await streamSseRequest({
        url: '/api/chat/stream',
        method: 'POST',
        body: initialRequest.body,
        signal: ctrl.abortController.signal,
        onEvent,
      })
    }
    else {
      await streamSseRequest({
        url: `/api/chat/runs/${encodeURIComponent(ctrl.runId!)}/stream`,
        method: 'GET',
        signal: ctrl.abortController.signal,
        lastEventId: ctrl.lastEventId ?? undefined,
        onEvent,
      })
    }
    return null
  }
  catch (err) {
    return err
  }
}

/**
 * 判断本次断流错误是否属于不可重连的致命错误：
 * - 返回错误提示文案：表示需要立即结束流并展示给用户
 * - 返回 null：表示允许进入指数退避重连流程
 */
function resolveFatalStreamError(attemptError: unknown, runId: string | null): string | null {
  // 4xx 业务或鉴权错误无法通过重连恢复，直接暴露错误文案
  if (attemptError instanceof ApiRequestError && attemptError.status >= 400 && attemptError.status < 500) {
    return `**请求失败**：${attemptError.message}`
  }

  // 尚未收到 meta 中的 runId，说明服务端任务未能建立，无法补帧重连
  if (!runId) {
    const reason = attemptError instanceof Error
      ? attemptError.message
      : '生成回复时发生错误，请稍后重试。'
    return `**请求失败**：${reason}`
  }

  return null
}

/** 将被手动中止的助手消息收敛为结束态，并把仍在运行中的工具卡片标记完成 */
function markAssistantMessageStopped(msg: ChatMessage | undefined): void {
  if (!msg || msg.role !== 'assistant') {
    return
  }
  msg.isStreaming = false
  if (msg.toolCalls) {
    msg.toolCalls.forEach((toolCall) => {
      if (toolCall.status === 'running') {
        toolCall.status = 'done'
      }
    })
  }
}

/** 从指定助手消息位置向前查找紧邻的上一条用户消息索引（未找到返回 -1） */
function findPrecedingUserMessageIndex(messages: ChatMessage[], assistantIndex: number): number {
  for (let i = assistantIndex - 1; i >= 0; i--) {
    if (messages[i]?.role === 'user') {
      return i
    }
  }
  return -1
}

/** 若会话与消息均已落库，先通知后端从该消息起向后截断数据库记录并回滚 LangGraph 检查点 */
async function truncateServerHistoryIfPersisted(
  conversationId: string,
  fromMessageId: string,
): Promise<void> {
  if (!conversationId.startsWith('temp_') && !fromMessageId.startsWith('local_')) {
    await truncateConversationMessages(conversationId, fromMessageId)
  }
}

// ============================================================================
// 4. 核心 Composable：多会话并发流式生命周期 Hook
// ============================================================================

/**
 * 多会话并发流式生命周期 Hook：
 * 1. 基于 Map<conversationId, Controller> 按会话独立托管流连接，切换会话后台继续接收
 * 2. 配合后端 Redis Streams 实现指数退避断线重连（携带 Last-Event-ID 增量补帧）
 * 3. F5 刷新进入 /c/:id 时查询活跃任务并无缝接续吐字
 * 4. 后台会话生成完成后标记未读红点，点击进入自动清除
 */
export function useChatStream() {
  const chatStore = useChatStore()

  // --------------------------------------------------------------------------
  // 4.1 响应式状态查询
  // --------------------------------------------------------------------------

  /** 当前激活会话是否正在流式生成 */
  const isStreaming = computed<boolean>(() => {
    const activeId = chatStore.activeConversationId
    return activeId !== null && streamingConversationIds.has(activeId)
  })

  /** 当前激活会话的断线重连状态（未在重连时为 null） */
  const activeReconnectState = computed<ReconnectState | null>(() => {
    const activeId = chatStore.activeConversationId
    if (!activeId) {
      return null
    }
    return reconnectingMap.get(activeId) ?? null
  })

  /** 判断指定会话是否正在流式生成中（用于侧边栏会话项状态展示） */
  function isConversationStreaming(conversationId: string): boolean {
    return streamingConversationIds.has(conversationId)
  }

  /** 判断指定会话是否存在未查看的后台完成红点 */
  function hasUnreadCompletion(conversationId: string): boolean {
    return unreadCompletedIds.has(conversationId)
  }

  /** 清除指定会话的后台完成未读红点 */
  function clearUnreadCompletion(conversationId: string): void {
    unreadCompletedIds.delete(conversationId)
  }

  // --------------------------------------------------------------------------
  // 4.2 会话键迁移与流生命周期控制
  // --------------------------------------------------------------------------

  /** 将控制器与各响应式集合的键从本地临时会话 ID 迁移到服务端真实会话 ID */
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

  /** 单条流生命周期结束后的统一收尾：刷出残余缓冲、释放控制器并按需点亮后台完成红点 */
  function finalizeStream(
    ctrl: ConversationStreamController,
    conversation: ChatConversation,
    targetMsg: ChatMessage,
    sawTerminalEvent: boolean,
  ): void {
    ctrl.flushPending()
    targetMsg.isStreaming = false
    conversation.updatedAt = Date.now()
    clearReconnectTimer(ctrl)

    // 仅当表内仍是当前控制器时再移除，避免误删同会话随后新建的新流
    if (controllers.get(ctrl.conversationId) === ctrl) {
      controllers.delete(ctrl.conversationId)
      streamingConversationIds.delete(ctrl.conversationId)
      reconnectingMap.delete(ctrl.conversationId)
    }

    // 后台会话自然完成后，若用户此刻正在查看其他会话，在侧边栏点亮完成提示红点
    if (
      sawTerminalEvent
      && !ctrl.stoppedByUser
      && !ctrl.detached
      && chatStore.activeConversationId !== ctrl.conversationId
    ) {
      unreadCompletedIds.add(ctrl.conversationId)
    }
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
    ctrl.flushPending()
    clearReconnectTimer(ctrl)
    ctrl.abortController.abort()

    if (ctrl.runId) {
      void stopChatRun(ctrl.runId).catch(() => undefined)
    }

    const conv = chatStore.conversations.find(c => c.id === conversationId)
    const lastMsg = conv?.messages[conv.messages.length - 1]
    markAssistantMessageStopped(lastMsg)

    controllers.delete(conversationId)
    streamingConversationIds.delete(conversationId)
    reconnectingMap.delete(conversationId)
  }

  /** 仅断开前端全部流订阅（如页面卸载），不通知后端中止，便于刷新后无缝接续 */
  function detachAllStreams(): void {
    for (const [conversationId, ctrl] of controllers.entries()) {
      ctrl.detached = true
      ctrl.flushPending()
      clearReconnectTimer(ctrl)
      ctrl.abortController.abort()
      streamingConversationIds.delete(conversationId)
      reconnectingMap.delete(conversationId)
    }
    controllers.clear()
  }

  /** 停止全部会话流并清空未读提示（用于退出登录清空工作区） */
  function stopAllGenerations(): void {
    const ids = [
      ...controllers.keys(),
    ]
    for (const id of ids) {
      stopGeneration(id)
    }
    unreadCompletedIds.clear()
  }

  // --------------------------------------------------------------------------
  // 4.3 SSE 事件分发与断线重连消费引擎
  // --------------------------------------------------------------------------

  /**
   * 处理单条服务端 SSE 事件帧，更新消息状态与缓冲区
   * @returns 是否为终态事件（error / done），用于通知外层循环正常结束
   */
  function applySseEvent(event: SseEvent, ctx: SseEventContext): boolean {
    const { ctrl, conversation, targetUserMsg, targetMsg, scheduleFlush } = ctx

    switch (event.type) {
      case 'meta': {
        ctrl.runId = event.runId
        if (conversation.id !== event.conversationId) {
          migrateConversationKey(ctrl, conversation.id, event.conversationId)
        }
        // 用服务端真实落库 ID 替换本地临时 ID，保证反馈、编辑重发与重新生成立即可用
        if (targetUserMsg) {
          targetUserMsg.id = event.userMessageId
        }
        targetMsg.id = event.messageId
        return false
      }

      case 'reasoning_delta': {
        ctrl.pendingReasoning += event.chunk
        scheduleFlush()
        return false
      }

      case 'reasoning_done': {
        ctrl.flushPending()
        targetMsg.reasoningDurationMs = event.durationMs
        return false
      }

      case 'tool_start': {
        ctrl.flushPending()
        const exists = targetMsg.toolCalls?.some(t => t.id === event.toolCallId)
        if (!exists) {
          targetMsg.toolCalls!.push({
            id: event.toolCallId,
            name: event.name,
            status: 'running',
            summary: event.label,
          })
        }
        return false
      }

      case 'tool_end': {
        ctrl.flushPending()
        const call = targetMsg.toolCalls?.find(t => t.id === event.toolCallId)
        if (call) {
          call.status = event.status
          if (event.summary) {
            call.summary = event.summary
          }
        }
        return false
      }

      case 'token': {
        ctrl.pendingContent += event.chunk
        scheduleFlush()
        return false
      }

      case 'error': {
        ctrl.flushPending()
        if (!targetMsg.content) {
          targetMsg.content = `**请求错误**：${event.message}`
        }
        targetMsg.isStreaming = false
        return true
      }

      case 'done': {
        ctrl.flushPending()
        targetMsg.isStreaming = false
        return true
      }

      default: {
        return false
      }
    }
  }

  /**
   * 统一流式消费与指数退避重连主循环：
   * 1. 注册控制器并按会话标记为生成中
   * 2. 首次按 initialRequest 发起建连（新提问 POST 或 刷新续接 GET）
   * 3. 收到事件帧后记录 Last-Event-ID 并交由 applySseEvent 分发更新 UI
   * 4. 若非终态意外断连且可恢复，按 1s / 2s / 4s 指数退避自动重连补帧
   * 5. 退出循环后在 finally 中统一刷缓冲与清理资源
   */
  async function consumeStreamWithReconnect(params: ConsumeStreamParams): Promise<void> {
    const { conversation, targetUserMsg, targetMsg, initialRequest } = params
    const initialRunId = initialRequest.kind === 'resume'
      ? initialRequest.runId
      : null

    const { ctrl, scheduleFlush } = createStreamController(
      conversation.id,
      initialRunId,
      targetMsg,
    )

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

      // 只要重新收到服务端事件帧，说明链路已恢复，立即清零重连状态
      if (reconnectAttempt > 0 || reconnectingMap.has(ctrl.conversationId)) {
        reconnectAttempt = 0
        reconnectingMap.delete(ctrl.conversationId)
      }

      const isTerminal = applySseEvent(event, {
        ctrl,
        conversation,
        targetUserMsg,
        targetMsg,
        scheduleFlush,
      })
      if (isTerminal) {
        sawTerminalEvent = true
      }
    }

    try {
      while (!ctrl.stoppedByUser && !ctrl.detached) {
        const attemptError = await executeStreamAttempt({
          ctrl,
          initialRequest,
          isFirstAttempt,
          onEvent: handleEvent,
        })
        isFirstAttempt = false

        if (sawTerminalEvent || ctrl.stoppedByUser || ctrl.detached) {
          break
        }

        // 进入错误判定或退避重连前，先将已缓冲的字符刷入界面
        ctrl.flushPending()

        const fatalMessage = resolveFatalStreamError(attemptError, ctrl.runId)
        if (fatalMessage) {
          if (!targetMsg.content) {
            targetMsg.content = fatalMessage
          }
          break
        }

        reconnectAttempt += 1
        if (reconnectAttempt > MAX_RECONNECT_ATTEMPTS) {
          if (!targetMsg.content) {
            targetMsg.content = '**网络连接中断**：自动重连多次失败，请刷新页面查看最新结果。'
          }
          break
        }

        reconnectingMap.set(ctrl.conversationId, {
          attempt: reconnectAttempt,
          maxAttempts: MAX_RECONNECT_ATTEMPTS,
        })

        // 指数退避等待：1s -> 2s -> 4s
        const delayMs = INITIAL_RECONNECT_DELAY_MS * (2 ** (reconnectAttempt - 1))
        await waitWithAbort(delayMs, ctrl)
      }
    }
    finally {
      finalizeStream(ctrl, conversation, targetMsg, sawTerminalEvent)
    }
  }

  // --------------------------------------------------------------------------
  // 4.4 流式任务发起与刷新续接
  // --------------------------------------------------------------------------

  /** 向会话追加助手占位消息，并发起新的流式提问请求 */
  async function runAssistantStream(
    conversation: ChatConversation,
    targetUserMsg: ChatMessage,
    prompt: string,
    attachments: ChatAttachment[] = [],
    isNewConversation = false,
  ): Promise<void> {
    const now = Date.now()
    const assistantMessage = createAssistantPlaceholder(createLocalMessageId(), now)

    conversation.messages.push(assistantMessage)
    conversation.updatedAt = now
    const targetMsg = conversation.messages[conversation.messages.length - 1]!

    // 新对话或本地临时会话不传 conversationId，由服务端创建真实会话并在首包 meta 返回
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

  /** 接续服务端仍在运行中的后台任务（F5 刷新后回放全部历史帧并实时续接） */
  async function attachToActiveRun(
    conversation: ChatConversation,
    activeRun: ActiveChatRun,
  ): Promise<void> {
    if (controllers.has(conversation.id)) {
      return
    }

    const assistantMessage = createAssistantPlaceholder(
      activeRun.assistantMessageId,
      activeRun.startedAt,
    )

    conversation.messages.push(assistantMessage)
    const targetMsg = conversation.messages[conversation.messages.length - 1]!

    await consumeStreamWithReconnect({
      conversation,
      targetMsg,
      initialRequest: { kind: 'resume', runId: activeRun.runId },
    })
  }

  /**
   * 切换或进入指定会话，并检测服务端是否有正在运行的后台任务：
   * - 若本页已有该会话的后台流，直接切换视图无缝查看
   * - 若为 F5 刷新后重新进入，先查 active-run 再拉历史消息，有活跃任务则立即接流吐字
   */
  async function selectAndResumeConversation(conversationId: string): Promise<void> {
    clearUnreadCompletion(conversationId)

    // 本页已有活跃流控制器或正在执行续接检测时，直接切换会话即可
    if (controllers.has(conversationId) || resumingConversationIds.has(conversationId)) {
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

  // --------------------------------------------------------------------------
  // 4.5 用户交互入口
  // --------------------------------------------------------------------------

  /** 发送新消息：若无激活会话则先创建本地临时会话，再追加用户消息并启动助手流式回复 */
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
    // 当前会话仍在生成中时禁止并发发送第二条消息
    if (conversation && controllers.has(conversation.id)) {
      return
    }

    if (!conversation) {
      isNewConversation = true
      const titleSource = content || attachments[0]?.name || '新对话'
      conversation = chatStore.createTempConversation(titleSource)
    }

    const now = Date.now()
    const userMessage: ChatMessage = {
      id: createLocalMessageId(),
      role: 'user',
      content,
      attachments: attachments.length > 0
        ? attachments
        : undefined,
      createdAt: now,
    }

    conversation.messages.push(userMessage)
    conversation.updatedAt = now
    const targetUserMsg = conversation.messages[conversation.messages.length - 1]!

    await runAssistantStream(
      conversation,
      targetUserMsg,
      content || `分析附件：${attachments.map(a => a.name).join(', ')}`,
      attachments,
      isNewConversation,
    )
  }

  /** 重新生成指定助手消息：回溯上一条用户提问，先截断服务端与本地历史再重新发送 */
  async function regenerateMessage(assistantMessageId: string): Promise<void> {
    const conv = chatStore.activeConversation
    if (!conv || controllers.has(conv.id)) {
      return
    }

    const assistantIdx = conv.messages.findIndex(m => m.id === assistantMessageId)
    if (assistantIdx === -1) {
      return
    }

    const userIdx = findPrecedingUserMessageIndex(conv.messages, assistantIdx)
    if (userIdx === -1) {
      return
    }

    const userMsg = conv.messages[userIdx]!
    const prompt = userMsg.content
    const attachments = userMsg.attachments ?? []
    if (!prompt && attachments.length === 0) {
      return
    }

    // 先同步截断服务端消息并回滚 LangGraph 检查点，再截断本地消息列表并重发
    await truncateServerHistoryIfPersisted(conv.id, userMsg.id)
    conv.messages.splice(userIdx)
    await sendMessage(prompt, attachments)
  }

  /** 编辑指定历史用户消息并重发：从该消息起同步截断服务端与本地后续对话再重新发送 */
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

    // 先同步截断服务端消息并回滚 LangGraph 检查点，避免刷新后出现旧分支历史
    await truncateServerHistoryIfPersisted(conv.id, messageId)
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
