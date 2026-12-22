import { onBeforeUnmount, ref } from 'vue'
import { createRequestId, streamSseRequest } from '@/utils/stream'

export interface SimpleTextStreamOptions {
  /** 流式接口地址（默认 `/api/chat/stream`） */
  endpoint?: string
  /** 每次收到文本后触发（例如配合 useSmartScroll.scrollToBottomIfPinned） */
  onChunk?: () => void
}

/**
 * 纯文本精简版 POST SSE 流式 Hook：
 * 底层直接复用 `@/utils/stream` 的 `streamSseRequest`，只保留纯文本累加状态。
 */
export function useSimpleTextStream(options: SimpleTextStreamOptions = {}) {
  const endpoint = options.endpoint ?? '/api/chat/stream'

  const text = ref('')
  const isStreaming = ref(false)
  const error = ref<string | null>(null)
  const lastEventId = ref<string | null>(null)
  const lastRequestId = ref<string | null>(null)

  let abortController: AbortController | null = null

  function stop() {
    if (abortController) {
      abortController.abort()
      abortController = null
    }
    isStreaming.value = false
  }

  async function start(body: Record<string, unknown>) {
    stop()
    text.value = ''
    error.value = null
    isStreaming.value = true

    const controller = new AbortController()
    abortController = controller
    const requestId = createRequestId()
    lastRequestId.value = requestId

    try {
      await streamSseRequest({
        url: endpoint,
        body,
        signal: controller.signal,
        requestId,
        lastEventId: lastEventId.value ?? undefined,
        onEvent(event, eventId) {
          lastEventId.value = eventId ?? event.id
          if (event.type === 'token') {
            text.value += event.chunk
            options.onChunk?.()
          }
          else if (event.type === 'error') {
            error.value = event.message
          }
        },
      })
    }
    catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return
      }
      error.value = err instanceof Error
        ? err.message
        : '流式请求异常'
    }
    finally {
      if (abortController === controller) {
        abortController = null
        isStreaming.value = false
      }
    }
  }

  onBeforeUnmount(() => {
    stop()
  })

  return {
    text,
    isStreaming,
    error,
    lastEventId,
    lastRequestId,
    start,
    stop,
  }
}
