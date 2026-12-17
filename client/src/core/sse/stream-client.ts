import type { ApiErrorResponse, SseEventFrame } from '@everyone-agent/shared'
import {

  LAST_EVENT_ID_HEADER,
  REQUEST_ID_HEADER,

  SseEventFrameSchema,
} from '@everyone-agent/shared'
import { ApiRequestError, authFetch, createRequestId } from '../http/auth-fetch'

export interface StreamSseOptions {
  url: string
  body: unknown
  signal: AbortSignal
  lastEventId?: string
  requestId?: string
  onEvent: (frame: SseEventFrame, eventId?: string) => void
}

/**
 * 生产级 Fetch SSE 流式客户端（严禁使用原生 EventSource）：
 * - 支持 POST JSON Body、Bearer 鉴权（自动无感刷新）、x-request-id 与 Last-Event-ID
 * - 支持 AbortController 随时停止生成
 * - 跨分片安全解析 SSE 帧并使用共享 Zod v4 SseEventFrameSchema 校验
 * - finally 严格释放 ReadableStream reader，防止长连接内存泄漏
 */
export async function streamSseRequest(options: StreamSseOptions): Promise<void> {
  const requestId = options.requestId ?? createRequestId()
  const headers = new Headers({
    'Content-Type': 'application/json',
    'Accept': 'text/event-stream',
    [REQUEST_ID_HEADER]: requestId,
  })

  if (options.lastEventId) {
    headers.set(LAST_EVENT_ID_HEADER, options.lastEventId)
  }

  const response = await authFetch(options.url, {
    method: 'POST',
    headers,
    body: JSON.stringify(options.body),
    signal: options.signal,
    requestId,
  })

  if (!response.ok) {
    let errPayload: ApiErrorResponse | null = null
    try {
      errPayload = (await response.json()) as ApiErrorResponse
    }
    catch {
      errPayload = null
    }
    throw new ApiRequestError(
      errPayload?.message || `流式请求失败 (${response.status})`,
      {
        status: response.status,
        code: errPayload?.code,
        requestId:
          errPayload?.requestId
          ?? response.headers.get(REQUEST_ID_HEADER)
          ?? requestId,
      },
    )
  }

  const stream = response.body
  if (!stream) {
    throw new Error('响应不包含可读流')
  }

  const reader = stream.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''

  const dispatchRawBlock = (block: string) => {
    const lines = block.split(/\r?\n/)
    let eventId: string | undefined
    const dataLines: string[] = []

    for (const line of lines) {
      if (!line || line.startsWith(':'))
        continue
      if (line.startsWith('id:')) {
        eventId = line.slice(3).trim()
      }
      else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart())
      }
    }

    if (dataLines.length === 0)
      return

    const rawData = dataLines.join('\n')
    if (rawData === '[DONE]')
      return

    try {
      const parsedJson: unknown = JSON.parse(rawData)
      const parsedFrame = SseEventFrameSchema.safeParse(parsedJson)
      if (parsedFrame.success) {
        options.onEvent(parsedFrame.data, eventId)
      }
    }
    catch {
      // Ignore malformed keep-alive or partial diagnostic frames
    }
  }

  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) {
        buffer += decoder.decode()
        break
      }

      buffer += decoder.decode(value, { stream: true })

      let boundaryIdx = buffer.indexOf('\n\n')
      while (boundaryIdx !== -1) {
        const block = buffer.slice(0, boundaryIdx)
        buffer = buffer.slice(boundaryIdx + 2)
        dispatchRawBlock(block)
        boundaryIdx = buffer.indexOf('\n\n')
      }
    }

    if (buffer.trim()) {
      dispatchRawBlock(buffer)
    }
  }
  finally {
    try {
      await reader.cancel()
    }
    catch {
      // ignore cancel errors on already-closed stream
    }
    reader.releaseLock()
  }
}
