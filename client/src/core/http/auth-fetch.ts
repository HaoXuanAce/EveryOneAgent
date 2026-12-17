import type { ApiErrorResponse, ApiResponse } from '@everyone-agent/shared'
import {

  REQUEST_ID_HEADER,
} from '@everyone-agent/shared'
import { useAuthStore } from '@/stores/auth'

export class ApiRequestError extends Error {
  public readonly status: number
  public readonly code?: number
  public readonly requestId?: string

  constructor(
    message: string,
    options: { status: number, code?: number, requestId?: string },
  ) {
    super(message)
    this.name = 'ApiRequestError'
    this.status = options.status
    this.code = options.code
    this.requestId = options.requestId
  }
}

export function createRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `req_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
}

export interface AuthFetchOptions extends RequestInit {
  skipAuth?: boolean
  requestId?: string
}

/**
 * 生产级 Fetch 封装：
 * - 自动生成并透传全链路 x-request-id
 * - 自动注入 Bearer Access Token
 * - 遇到 401 时并发无感刷新双 Token（全局去重，多个并发请求仅触发一次 /auth/refresh）并自动重试
 */
export async function authFetch(
  input: string,
  options: AuthFetchOptions = {},
): Promise<Response> {
  const { skipAuth = false, requestId = createRequestId(), ...init } = options
  const authStore = useAuthStore()

  const buildHeaders = (token?: string | null): Headers => {
    const headers = new Headers(init.headers)
    if (!headers.has(REQUEST_ID_HEADER)) {
      headers.set(REQUEST_ID_HEADER, requestId)
    }
    if (!skipAuth && token) {
      headers.set('Authorization', `Bearer ${token}`)
    }
    return headers
  }

  let response = await fetch(input, {
    ...init,
    headers: buildHeaders(authStore.accessToken),
  })

  if (response.status === 401 && !skipAuth && authStore.refreshToken) {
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

export async function apiJson<T>(
  input: string,
  options: AuthFetchOptions = {},
): Promise<T> {
  const headers = new Headers(options.headers)
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  const response = await authFetch(input, { ...options, headers })
  const requestId = response.headers.get(REQUEST_ID_HEADER) ?? undefined

  let payload: ApiResponse<T> | ApiErrorResponse | null = null
  try {
    payload = (await response.json()) as ApiResponse<T> | ApiErrorResponse
  }
  catch {
    payload = null
  }

  if (!response.ok || (payload && payload.code !== 0)) {
    throw new ApiRequestError(
      payload?.message || `请求失败 (${response.status})`,
      {
        status: response.status,
        code: payload?.code,
        requestId: payload?.requestId ?? requestId,
      },
    )
  }

  return (payload as ApiResponse<T>).data
}
