import type { ApiErrorResponse, SseEvent } from '@everyone-agent/shared'
import { LAST_EVENT_ID_HEADER, REQUEST_ID_HEADER } from '@everyone-agent/shared'
import { useAuthStore } from '@/stores/auth'
import { ApiRequestError } from './request'

export function createRequestId(): string {
  return crypto.randomUUID()
}

export interface AuthFetchOptions extends RequestInit {
  requestId?: string
}

/**
 * SSE 专用鉴权 Fetch 封装（Axios 浏览器端不支持 fetch ReadableStream 流式消费）：
 * - 自动注入 x-request-id 与 Bearer Access Token
 * - 遇到 401 时并发无感刷新双 Token 并自动重试一次
 */
export async function authFetch(
  input: string,
  options: AuthFetchOptions = {},
): Promise<Response> {
  const { requestId = createRequestId(), ...init } = options
  const authStore = useAuthStore()

  const buildHeaders = (token?: string | null): Headers => {
    const headers = new Headers(init.headers)
    if (!headers.has(REQUEST_ID_HEADER)) {
      headers.set(REQUEST_ID_HEADER, requestId)
    }
    if (token) {
      headers.set('Authorization', `Bearer ${token}`)
    }
    return headers
  }

  let response = await fetch(input, {
    ...init,
    headers: buildHeaders(authStore.accessToken),
  })

  if (response.status === 401 && authStore.refreshToken) {
    const refreshed = await authStore.refreshTokens()
    if (refreshed && authStore.accessToken) {
      response = await fetch(input, {
        ...init,
        headers: buildHeaders(authStore.accessToken),
      })
    }
  }

  return response
}

export interface StreamSseOptions {
  url: string
  method?: 'POST' | 'GET'
  body?: unknown
  signal: AbortSignal
  lastEventId?: string
  requestId?: string
  onEvent: (frame: SseEvent, eventId?: string) => void
}

/**
 * 生产级 Fetch SSE 流式客户端（严禁使用原生 EventSource）：
 * - 支持 POST 发起新流与 GET 断线续传，自动注入 Bearer 鉴权（无感刷新）、x-request-id 与 Last-Event-ID
 * - 支持 AbortController 随时停止生成
 * - 跨分片安全解析 SSE 帧，finally 严格释放 ReadableStream reader
 */
export async function streamSseRequest(options: StreamSseOptions): Promise<void> {
  const method = options.method ?? 'POST'
  const requestId = options.requestId ?? createRequestId()
  const headers = new Headers({
    Accept: 'text/event-stream',
    [REQUEST_ID_HEADER]: requestId,
  })

  if (options.body !== undefined) {
    headers.set('Content-Type', 'application/json')
  }

  if (options.lastEventId) {
    headers.set(LAST_EVENT_ID_HEADER, options.lastEventId)
  }

  const response = await authFetch(options.url, {
    method,
    headers,
    body: options.body !== undefined
      ? JSON.stringify(options.body)
      : undefined,
    signal: options.signal,
    requestId,
  })

  if (!response.ok) {
    const errPayload = (await response.json()) as ApiErrorResponse
    throw new ApiRequestError(errPayload.message, {
      status: response.status,
      code: errPayload.code,
      requestId: errPayload.requestId,
    })
  }

  const reader = response.body!.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''

  const dispatchRawBlock = (block: string) => {
    const lines = block.split(/\r?\n/)
    let eventId: string | undefined
    const dataLines: string[] = []

    for (const line of lines) {
      if (!line || line.startsWith(':')) {
        continue
      }
      if (line.startsWith('id:')) {
        eventId = line.slice(3).trim()
      }
      else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart())
      }
    }

    if (dataLines.length === 0) {
      return
    }

    const parsed = JSON.parse(dataLines.join('\n')) as SseEvent
    options.onEvent(parsed, eventId ?? parsed.id)
  }

  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) {
        buffer += decoder.decode()
        break
      }

      buffer += decoder.decode(value, { stream: true })
      const events = buffer.split(/\r?\n\r?\n/)
      buffer = events.pop() ?? ''

      for (const block of events) {
        if (block.trim()) {
          dispatchRawBlock(block)
        }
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
