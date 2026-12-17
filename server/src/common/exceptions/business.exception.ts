import type { ErrorCodeValue, ErrorDetail } from '@everyone-agent/shared'
import { HttpException, HttpStatus } from '@nestjs/common'

export interface BusinessExceptionOptions {
  code: ErrorCodeValue
  message: string
  httpStatus?: HttpStatus
  details?: ErrorDetail[]
}

export class BusinessException extends HttpException {
  public readonly code: ErrorCodeValue
  public readonly details?: ErrorDetail[]

  constructor(options: BusinessExceptionOptions) {
    super(
      {
        code: options.code,
        message: options.message,
        details: options.details,
      },
      options.httpStatus ?? HttpStatus.BAD_REQUEST,
    )
    this.code = options.code
    this.details = options.details
  }
}
