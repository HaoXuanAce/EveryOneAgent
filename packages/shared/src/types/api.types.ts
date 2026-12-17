import type { ErrorCodeValue } from '../constants/error-codes.js'

export interface ApiResponse<T = unknown> {
  code: ErrorCodeValue | number
  message: string
  data: T
  requestId: string
  timestamp: string
}

export interface ErrorDetail {
  field?: string
  reason: string
}

export interface ApiErrorResponse extends ApiResponse<null> {
  details?: ErrorDetail[]
}
