import type { ApiErrorResponse, ErrorCodeValue, ErrorDetail } from '@everyone-agent/shared'
import type { ExceptionFilter } from '@nestjs/common'
import type { Response } from 'express'
import type { TracedRequest } from '../middlewares/request-id.middleware'
import {

  ErrorCode,

} from '@everyone-agent/shared'
import {
  ArgumentsHost,
  Catch,

  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common'
import { BusinessException } from '../exceptions/business.exception'
import { RequestContext } from '../utils/request-context'

const HTTP_STATUS_TO_ERROR_CODE: Record<number, ErrorCodeValue> = {
  [HttpStatus.BAD_REQUEST]: ErrorCode.BAD_REQUEST,
  [HttpStatus.UNAUTHORIZED]: ErrorCode.UNAUTHORIZED,
  [HttpStatus.FORBIDDEN]: ErrorCode.FORBIDDEN,
  [HttpStatus.NOT_FOUND]: ErrorCode.NOT_FOUND,
  [HttpStatus.CONFLICT]: ErrorCode.CONFLICT,
  [HttpStatus.TOO_MANY_REQUESTS]: ErrorCode.TOO_MANY_REQUESTS,
}

function mapHttpStatusToErrorCode(status: number): ErrorCodeValue {
  return (
    HTTP_STATUS_TO_ERROR_CODE[status]
    ?? (status >= 500
      ? ErrorCode.INTERNAL_ERROR
      : ErrorCode.BAD_REQUEST)
  )
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name)

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp()
    const request = ctx.getRequest<TracedRequest>()
    const response = ctx.getResponse<Response>()

    // SSE or streaming endpoints may have already flushed headers
    if (response.headersSent) {
      return
    }

    const requestId = RequestContext.getRequestId() ?? request.requestId ?? ''
    let httpStatus: number = HttpStatus.INTERNAL_SERVER_ERROR
    let code: ErrorCodeValue = ErrorCode.INTERNAL_ERROR
    let message = 'Internal server error'
    let details: ErrorDetail[] | undefined

    if (exception instanceof BusinessException) {
      httpStatus = exception.getStatus()
      code = exception.code
      message = exception.message
      details = exception.details
    }
    else if (exception instanceof HttpException) {
      httpStatus = exception.getStatus()
      code = mapHttpStatusToErrorCode(httpStatus)
      const exceptionResponse = exception.getResponse()

      if (typeof exceptionResponse === 'string') {
        message = exceptionResponse
      }
      else if (
        typeof exceptionResponse === 'object'
        && exceptionResponse !== null
      ) {
        const body = exceptionResponse as Record<string, unknown>
        if (Array.isArray(body.message)) {
          message = body.message.map(String).join('; ')
        }
        else if (typeof body.message === 'string') {
          message = body.message
        }
        else {
          message = exception.message
        }
      }
    }
    else if (exception instanceof Error) {
      message
        = process.env.NODE_ENV === 'production'
          ? 'Internal server error'
          : exception.message
    }

    const logPayload = {
      method: request.method,
      path: request.originalUrl || request.url,
      httpStatus,
      code,
      message,
      ...(details && details.length > 0
        ? { details }
        : {}),
    }

    if (httpStatus >= 500) {
      this.logger.error(
        logPayload,
        exception instanceof Error
          ? exception.stack
          : undefined,
      )
    }
    else {
      this.logger.warn(logPayload)
    }

    const payload: ApiErrorResponse = {
      code,
      message,
      data: null,
      requestId,
      timestamp: new Date().toISOString(),
      ...(details && details.length > 0
        ? { details }
        : {}),
    }

    response.status(httpStatus).json(payload)
  }
}
