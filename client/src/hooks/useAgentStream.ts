import type { ApiErrorResponse, CitationItem, SseEvent, TokenUsage } from '@everyone-agent/shared'
import type {
  DualApprovalUiBlock,
  MarkdownUiBlock,
  NodeProgressUiBlock,
  RiskClauseUiBlock,
  RiskLevel,
  TimeTravelUiBlock,
  UiActionEvent,
  UiBlock,
} from '@/types/agent-ui'
import {
  ForkCheckpointDtoSchema,
  LAST_EVENT_ID_HEADER,
  REQUEST_ID_HEADER,
  ResumeInterruptDtoSchema,
  SendChatMessageDtoSchema,
} from '@everyone-agent/shared'
import { onBeforeUnmount, reactive, ref } from 'vue'
import { apiJson, authFetch, createRequestId } from '@/utils/request'

interface ZodLikeSchema<TOutput = unknown> {
  safeParse: (input: unknown) =>
    | { success: true, data: TOutput }
    | { success: false, error: { issues: Array<{ message: string }> } }
}

export interface AgentStreamOptions {
  /** 默认流式接口地址 */
  streamEndpoint?: string
  /** HITL 人工审批恢复接口模板（默认 `/api/approvals/resume`） */
  approvalEndpoint?: string | ((threadId: string) => string)
  /** Time Travel 分叉接口模板（默认 `/api/threads/${threadId}/fork`） */
  forkEndpoint?: (threadId: string) => string
  /** 可选覆盖前置校验的共享 Zod v4 Schema（默认使用 SendChatMessageDtoSchema） */
  inputSchema?: ZodLikeSchema
  /** 每次 rAF 合批刷入 UI 或新增卡片后回调（适合对接 useSmartScroll.scrollToBottomIfPinned） */
  onContentUpdate?: () => void
}

export interface AgentStreamStats {
  /** 实际收到的原始 SSE token 帧总数 */
  rawTokenFrames: number
  /** 经过 rAF 合批后真正刷入 Vue 响应式状态的渲染次数 */
  rafFlushCount: number
  /** 最后接收到的 SSE 事件 ID（供断线续传 Last-Event-ID 使用） */
  lastEventId: string | null
  /** 最近一次请求的 x-request-id */
  lastRequestId: string | null
}

interface RiskClausePayloadProps {
  title: string
  riskLevel: RiskLevel
  clauseRef?: string
  excerpt: string
  matchedPolicies: string[]
  suggestion: string
}

/**
 * 生产级 POST SSE 流式引擎（完整版）：
 * 1. 前置同源 Zod v4 校验（与后端共用 `@everyone-agent/shared`）
 * 2. 手动消费 `fetch` + `ReadableStream` + `TextDecoder({ stream: true })` + `sseBuffer` 处理粘包/拆包
 * 3. 高频 Token 60fps `requestAnimationFrame` 帧合批（非响应式缓冲区 + 帧数对比统计）
 * 4. 协议驱动异构 `blocks: Ref<UiBlock[]>`（Markdown / 进度条 / 风险卡 / 会签表单 / 时空分叉轴）
 * 5. 反向人机协同闭环 `handleUiAction()`（带 `submitting` 防连点锁，办结后原地冻结卡片）
 */
export function useAgentStream(options: AgentStreamOptions = {}) {
  const streamEndpoint = options.streamEndpoint ?? '/api/chat/stream'
  const inputSchema: ZodLikeSchema = options.inputSchema ?? SendChatMessageDtoSchema

  const blocks = ref<UiBlock[]>([])
  const citations = ref<CitationItem[]>([])
  const reasoning = ref('')
  const reasoningDurationMs = ref<number | null>(null)
  const usage = ref<TokenUsage | null>(null)
  const activeThreadId = ref<string | null>(null)
  const isStreaming = ref(false)
  const error = ref<string | null>(null)

  const stats = reactive<AgentStreamStats>({
    rawTokenFrames: 0,
    rafFlushCount: 0,
    lastEventId: null,
    lastRequestId: null,
  })

  // 非响应式纯 JS 缓冲区：高频 Token 到达时不触发 Vue 依赖收集
  let pendingTokenBuffer = ''
  let pendingReasoningBuffer = ''
  let rafId: number | null = null
  let activeMarkdownBlockId: string | null = null
  let abortController: AbortController | null = null

  function ensureActiveMarkdownBlock(): MarkdownUiBlock {
    if (activeMarkdownBlockId) {
      const existing = blocks.value.find(
        (b): b is MarkdownUiBlock =>
          b.kind === 'markdown' && b.id === activeMarkdownBlockId,
      )
      if (existing)
        return existing
    }

    const newBlock: MarkdownUiBlock = {
      id: `md_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      kind: 'markdown',
      content: '',
      streaming: true,
    }
    blocks.value.push(newBlock)
    activeMarkdownBlockId = newBlock.id
    return newBlock
  }

  function closeActiveMarkdownBlock() {
    if (!activeMarkdownBlockId)
      return
    const block = blocks.value.find(
      (b): b is MarkdownUiBlock =>
        b.kind === 'markdown' && b.id === activeMarkdownBlockId,
    )
    if (block) {
      block.streaming = false
    }
    activeMarkdownBlockId = null
  }

  function flushPendingTokens() {
    rafId = null
    if (!pendingTokenBuffer && !pendingReasoningBuffer)
      return

    if (pendingReasoningBuffer) {
      reasoning.value += pendingReasoningBuffer
      pendingReasoningBuffer = ''
    }

    if (pendingTokenBuffer) {
      const target = ensureActiveMarkdownBlock()
      target.content += pendingTokenBuffer
      pendingTokenBuffer = ''
    }

    stats.rafFlushCount++
    options.onContentUpdate?.()
  }

  function scheduleFlush() {
    if (rafId !== null)
      return
    rafId = requestAnimationFrame(flushPendingTokens)
  }

  function cancelScheduledFlush() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId)
      rafId = null
    }
  }

  function upsertNodeProgress(event: Extract<SseEvent, { type: 'node_progress' }>) {
    const groupId = event.groupId ?? event.threadId
    let block = blocks.value.find(
      (b): b is NodeProgressUiBlock =>
        b.kind === 'node_progress' && b.groupId === groupId,
    )

    const label = event.label || event.node

    if (!block) {
      block = {
        id: `progress_${groupId}`,
        kind: 'node_progress',
        groupId,
        activeNode: event.node,
        status: event.status,
        label,
        progress: event.progress ?? (event.status === 'completed'
          ? 100
          : 10),
        steps: [],
      }
      blocks.value.push(block)
    }

    block.activeNode = event.node
    block.status = event.status
    block.label = label
    if (typeof event.progress === 'number') {
      block.progress = Math.max(0, Math.min(100, event.progress))
    }

    const existingStep = block.steps.find(s => s.node === event.node)
    if (existingStep) {
      existingStep.status = event.status
      existingStep.label = label
      if (typeof event.progress === 'number') {
        existingStep.progress = event.progress
      }
    }
    else {
      block.steps.push({
        node: event.node,
        status: event.status,
        label,
        progress: event.progress,
      })
    }

    const total = block.steps.length
    const completed = block.steps.filter(s => s.status === 'completed').length
    block.totalWorkers = total
    block.completedWorkers = completed

    options.onContentUpdate?.()
  }

  function handleUiBlockEvent(event: Extract<SseEvent, { type: 'ui_block' }>) {
    flushPendingTokens()
    closeActiveMarkdownBlock()

    const { blockId, mode = 'append', payload } = event
    let nextBlock: UiBlock | null = null

    if (payload.kind === 'checkpoint_timeline') {
      const timelineBlock: TimeTravelUiBlock = {
        id: blockId,
        kind: 'time_travel',
        threadId: event.threadId,
        checkpoints: payload.checkpoints,
        submittingCheckpointId: null,
        lastForkedCheckpointId: null,
      }
      nextBlock = timelineBlock
    }
    else if (payload.kind === 'custom' && payload.component === 'risk_clause') {
      const props = payload.props as unknown as RiskClausePayloadProps
      const riskBlock: RiskClauseUiBlock = {
        id: blockId,
        kind: 'risk_clause',
        title: props.title,
        riskLevel: props.riskLevel,
        clauseRef: props.clauseRef,
        excerpt: props.excerpt,
        matchedPolicies: props.matchedPolicies,
        suggestion: props.suggestion,
      }
      nextBlock = riskBlock
    }

    if (!nextBlock)
      return

    if (mode === 'replace') {
      const idx = blocks.value.findIndex(b => b.id === blockId)
      if (idx !== -1) {
        blocks.value[idx] = nextBlock
        options.onContentUpdate?.()
        return
      }
    }

    blocks.value.push(nextBlock)
    options.onContentUpdate?.()
  }

  function handleSseEvent(event: SseEvent) {
    stats.lastEventId = event.id
    if (event.threadId) {
      activeThreadId.value = event.threadId
    }

    switch (event.type) {
      case 'meta':
        activeThreadId.value = event.threadId
        if (event.requestId) {
          stats.lastRequestId = event.requestId
        }
        break

      case 'node_progress':
        upsertNodeProgress(event)
        break

      case 'reasoning_delta':
        pendingReasoningBuffer += event.chunk
        scheduleFlush()
        break

      case 'reasoning_done':
        flushPendingTokens()
        reasoningDurationMs.value = event.durationMs
        break

      case 'token':
        stats.rawTokenFrames++
        pendingTokenBuffer += event.chunk
        scheduleFlush()
        break

      case 'citations':
        citations.value = event.items
        break

      case 'ui_block':
        handleUiBlockEvent(event)
        break

      case 'interrupt': {
        flushPendingTokens()
        closeActiveMarkdownBlock()

        const approvalBlock: DualApprovalUiBlock = {
          id: `interrupt_${event.interruptId}`,
          kind: 'dual_approval',
          threadId: event.threadId,
          interruptId: event.interruptId,
          payload: event.payload,
          submitting: false,
          resolved: false,
        }
        blocks.value.push(approvalBlock)
        options.onContentUpdate?.()
        break
      }

      case 'done':
        flushPendingTokens()
        closeActiveMarkdownBlock()
        if (event.usage) {
          usage.value = event.usage
        }
        break

      case 'error':
        flushPendingTokens()
        closeActiveMarkdownBlock()
        error.value = event.message
        break

      default:
        break
    }
  }

  function stop() {
    if (abortController) {
      abortController.abort()
      abortController = null
    }
    cancelScheduledFlush()
    flushPendingTokens()
    closeActiveMarkdownBlock()
    isStreaming.value = false
  }

  function reset() {
    stop()
    blocks.value = []
    citations.value = []
    reasoning.value = ''
    reasoningDurationMs.value = null
    usage.value = null
    error.value = null
    stats.rawTokenFrames = 0
    stats.rafFlushCount = 0
    stats.lastEventId = null
  }

  async function startStream(
    rawInput: unknown,
    customOptions?: { endpoint?: string, resumeFromLastEvent?: boolean },
  ): Promise<boolean> {
    error.value = null

    // 1. 前置同源 Zod v4 校验
    const parsed = inputSchema.safeParse(rawInput)
    if (!parsed.success) {
      error.value = parsed.error.issues[0]!.message
      return false
    }

    stop()
    isStreaming.value = true

    const controller = new AbortController()
    abortController = controller
    const requestId = createRequestId()
    stats.lastRequestId = requestId

    const headers = new Headers({
      'Content-Type': 'application/json',
      'Accept': 'text/event-stream',
      [REQUEST_ID_HEADER]: requestId,
    })

    if (customOptions?.resumeFromLastEvent && stats.lastEventId) {
      headers.set(LAST_EVENT_ID_HEADER, stats.lastEventId)
    }

    let reader: ReadableStreamDefaultReader<Uint8Array> | null = null

    try {
      const response = await authFetch(customOptions?.endpoint ?? streamEndpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(parsed.data),
        signal: controller.signal,
        requestId,
      })

      if (!response.ok) {
        const errBody = (await response.json()) as ApiErrorResponse
        throw new Error(errBody.message)
      }

      reader = response.body!.getReader()
      const decoder = new TextDecoder('utf-8')
      let sseBuffer = ''

      const dispatchBlock = (rawBlock: string) => {
        const lines = rawBlock.split(/\r?\n/)
        let frameId: string | undefined
        const dataLines: string[] = []

        for (const line of lines) {
          if (!line || line.startsWith(':'))
            continue
          if (line.startsWith('id:')) {
            frameId = line.slice(3).trim()
          }
          else if (line.startsWith('data:')) {
            dataLines.push(line.slice(5).trimStart())
          }
        }

        if (dataLines.length === 0)
          return

        const json = JSON.parse(dataLines.join('\n')) as SseEvent
        if (frameId) {
          stats.lastEventId = frameId
        }
        handleSseEvent(json)
      }

      while (true) {
        const { value, done } = await reader.read()
        if (done) {
          sseBuffer += decoder.decode()
          break
        }

        sseBuffer += decoder.decode(value, { stream: true })
        const events = sseBuffer.split(/\r?\n\r?\n/)
        sseBuffer = events.pop() ?? ''

        for (const block of events) {
          if (block.trim()) {
            dispatchBlock(block)
          }
        }
      }

      if (sseBuffer.trim()) {
        dispatchBlock(sseBuffer)
      }

      return true
    }
    catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return false
      }
      error.value = err instanceof Error
        ? err.message
        : '流式请求异常'
      return false
    }
    finally {
      cancelScheduledFlush()
      flushPendingTokens()
      closeActiveMarkdownBlock()

      if (reader) {
        try {
          await reader.cancel()
        }
        catch {
          // ignore
        }
        reader.releaseLock()
      }

      if (abortController === controller) {
        abortController = null
        isStreaming.value = false
      }
    }
  }

  /**
   * 反向人机协同闭环：
   * 统一接收 Generative UI 卡片抛出的 `@action` 事件，带防连点锁、Zod 校验与原地办结冻结
   */
  async function handleUiAction(action: UiActionEvent): Promise<void> {
    if (action.type === 'approval_submit') {
      const block = blocks.value.find(
        (b): b is DualApprovalUiBlock =>
          b.kind === 'dual_approval' && b.id === action.blockId,
      )
      if (!block || block.submitting || block.resolved)
        return

      const dto = {
        threadId: action.threadId,
        decisions: {
          [action.interruptId]: action.decision,
        },
      }
      const validated = ResumeInterruptDtoSchema.safeParse(dto)
      if (!validated.success) {
        block.errorMessage = validated.error.issues[0]!.message
        return
      }

      block.submitting = true
      block.errorMessage = undefined

      try {
        const endpoint = typeof options.approvalEndpoint === 'function'
          ? options.approvalEndpoint(action.threadId)
          : (options.approvalEndpoint ?? '/api/approvals/resume')

        await apiJson(endpoint, {
          method: 'POST',
          body: JSON.stringify(validated.data),
        })

        block.resolved = true
        block.resolvedDecision = action.decision
      }
      catch (err) {
        block.errorMessage = err instanceof Error
          ? err.message
          : '提交审批失败'
      }
      finally {
        block.submitting = false
      }
      return
    }

    if (action.type === 'fork_checkpoint') {
      const block = blocks.value.find(
        (b): b is TimeTravelUiBlock =>
          b.kind === 'time_travel' && b.id === action.blockId,
      )
      if (!block || block.submittingCheckpointId)
        return

      const dto = {
        threadId: action.threadId,
        checkpointId: action.checkpointId,
        ...(action.asNode
          ? { asNode: action.asNode }
          : {}),
        ...(action.patchValues
          ? { patchValues: action.patchValues }
          : {}),
        ...(action.reason
          ? { reason: action.reason }
          : {}),
      }

      const validated = ForkCheckpointDtoSchema.safeParse(dto)
      if (!validated.success) {
        block.errorMessage = validated.error.issues[0]!.message
        return
      }

      block.submittingCheckpointId = action.checkpointId
      block.errorMessage = undefined

      try {
        const endpoint = options.forkEndpoint
          ? options.forkEndpoint(action.threadId)
          : `/api/threads/${encodeURIComponent(action.threadId)}/fork`

        await apiJson(endpoint, {
          method: 'POST',
          body: JSON.stringify(validated.data),
        })

        block.lastForkedCheckpointId = action.checkpointId
      }
      catch (err) {
        block.errorMessage = err instanceof Error
          ? err.message
          : '发起分叉失败'
      }
      finally {
        block.submittingCheckpointId = null
      }
    }
  }

  onBeforeUnmount(() => {
    stop()
  })

  return {
    blocks,
    citations,
    reasoning,
    reasoningDurationMs,
    usage,
    activeThreadId,
    isStreaming,
    error,
    stats,
    startStream,
    stop,
    reset,
    handleUiAction,
  }
}
