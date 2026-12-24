/** 前端统一接口请求异常类（抹平 Axios 与 Fetch SSE 的报错结构，携带状态码、业务码与链路 ID） */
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
