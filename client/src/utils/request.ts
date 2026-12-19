import type { ApiErrorResponse, ApiResponse } from '@everyone-agent/shared'
import type { AxiosError, AxiosRequestConfig, InternalAxiosRequestConfig } from 'axios'
import { REQUEST_ID_HEADER } from '@everyone-agent/shared'
import axios from 'axios'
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

export interface RequestConfig extends AxiosRequestConfig {
  requestId?: string
  _retried?: boolean
}

interface InternalRequestConfig extends InternalAxiosRequestConfig {
  requestId?: string
  _retried?: boolean
}

// 这些公开鉴权接口返回 401 时不触发自动刷新 Token，避免密码错误重试或刷新接口死循环
const NO_REFRESH_URLS = new Set(['/auth/login', '/auth/register', '/auth/refresh'])

const instance = axios.create({
  baseURL: '/api',
  timeout: 30_000,
  headers: {
    'Content-Type': 'application/json',
  },
})

instance.interceptors.request.use((config: InternalRequestConfig) => {
  const authStore = useAuthStore()
  const requestId = config.requestId ?? crypto.randomUUID()
  config.requestId = requestId

  if (!config.headers.has(REQUEST_ID_HEADER)) {
    config.headers.set(REQUEST_ID_HEADER, requestId)
  }

  if (authStore.accessToken) {
    config.headers.set('Authorization', `Bearer ${authStore.accessToken}`)
  }

  return config
})

instance.interceptors.response.use(
  (response) => {
    const payload = response.data as ApiResponse<unknown> | ApiErrorResponse
    if (payload.code !== 0) {
      throw new ApiRequestError(payload.message, {
        status: response.status,
        code: payload.code,
        requestId: payload.requestId,
      })
    }
    return payload.data as never
  },
  async (error: AxiosError<ApiErrorResponse>) => {
    const config = error.config as InternalRequestConfig | undefined
    const status = error.response?.status

    if (status === 401 && config && !config._retried && !NO_REFRESH_URLS.has(config.url!)) {
      const authStore = useAuthStore()
      if (authStore.refreshToken) {
        config._retried = true
        const refreshed = await authStore.refreshTokens()
        if (refreshed && authStore.accessToken) {
          config.headers.set('Authorization', `Bearer ${authStore.accessToken}`)
          return instance.request(config)
        }
      }
    }

    if (error.response) {
      const payload = error.response.data
      throw new ApiRequestError(payload.message, {
        status: error.response.status,
        code: payload.code,
        requestId: payload.requestId,
      })
    }

    throw new ApiRequestError(error.message, { status: 0 })
  },
)

const request = {
  get<T>(url: string, config?: RequestConfig): Promise<T> {
    return instance.get(url, config) as Promise<T>
  },
  post<T>(url: string, data?: unknown, config?: RequestConfig): Promise<T> {
    return instance.post(url, data, config) as Promise<T>
  },
  put<T>(url: string, data?: unknown, config?: RequestConfig): Promise<T> {
    return instance.put(url, data, config) as Promise<T>
  },
  patch<T>(url: string, data?: unknown, config?: RequestConfig): Promise<T> {
    return instance.patch(url, data, config) as Promise<T>
  },
  delete<T>(url: string, config?: RequestConfig): Promise<T> {
    return instance.delete(url, config) as Promise<T>
  },
}

export default request
