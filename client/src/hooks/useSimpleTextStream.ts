import type { SseEvent } from '@everyone-agent/shared'
import { LAST_EVENT_ID_HEADER, REQUEST_ID_HEADER } from '@everyone-agent/shared'
import { onBeforeUnmount, ref } from 'vue'
import { authFetch, createRequestId } from '@/utils/stream'

export interface SimpleTextStreamOptions {
  /** 流式接口地址（默认 `/api/chat/stream`） */
  endpoint?: string
  /** 每次收到文本后触发（例如配合 useSmartScroll.scrollToBottomIfPinned） */
  onChunk?: () => void
}

/**
 * 纯文本学习版 POST SSE 流式引擎（告别原生 EventSource）：
 * - 支持 POST Body 与自定义 Authorization / x-request-id / Last-Event-ID 请求头
 * - `TextDecoder.decode(value, { stream: true })` 防中文多字节拆包乱码
 * - `sseBuffer` 按 `\n\n` 切包，半包通过 `events.pop() ?? ''` 留回缓冲区
 * - `AbortController` 随时停止生成，静默忽略 AbortError，卸载时自动清理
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

    const headers = new Headers({
      'Content-Type': 'application/json',
      'Accept': 'text/event-stream',
      [REQUEST_ID_HEADER]: requestId,
    })

    if (lastEventId.value) {
      headers.set(LAST_EVENT_ID_HEADER, lastEventId.value)
    }

    let reader: ReadableStreamDefaultReader<Uint8Array> | null = null

    try {
      const response = await authFetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
        requestId,
      })

      if (!response.ok) {
        throw new Error(`流式请求失败 (${response.status})`)
      }

      reader = response.body!.getReader()
      const decoder = new TextDecoder('utf-8')
      let sseBuffer = ''

      const consumeBlock = (rawBlock: string) => {
        const lines = rawBlock.split(/\r?\n/)
        const dataLines: string[] = []

        for (const line of lines) {
          if (!line || line.startsWith(':')) {
            continue
          }
          if (line.startsWith('id:')) {
            lastEventId.value = line.slice(3).trim()
          }
          else if (line.startsWith('data:')) {
            dataLines.push(line.slice(5).trimStart())
          }
        }

        if (dataLines.length === 0) {
          return
        }

        const parsed = JSON.parse(dataLines.join('\n')) as SseEvent
        lastEventId.value = parsed.id
        if (parsed.type === 'token') {
          text.value += parsed.chunk
          options.onChunk?.()
        }
        else if (parsed.type === 'error') {
          error.value = parsed.message
        }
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
            consumeBlock(block)
          }
        }
      }

      if (sseBuffer.trim()) {
        consumeBlock(sseBuffer)
      }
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
