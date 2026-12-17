import type { ApiResponse } from '@everyone-agent/shared'
import type { NestInterceptor } from '@nestjs/common'
import type { Response } from 'express'
import type { Observable } from 'rxjs'
import type { TracedRequest } from '../middlewares/request-id.middleware'
import { ErrorCode } from '@everyone-agent/shared'
import {
  CallHandler,
  ExecutionContext,
  Injectable,

  StreamableFile,
} from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { map } from 'rxjs'
import { SKIP_TRANSFORM_KEY } from '../decorators/skip-transform.decorator'
import { RequestContext } from '../utils/request-context'

@Injectable()
export class TransformInterceptor<T> implements NestInterceptor<
  T,
  ApiResponse<T> | T
> {
  constructor(private readonly reflector: Reflector) {}

  intercept(
    context: ExecutionContext,
    next: CallHandler<T>,
  ): Observable<ApiResponse<T> | T> {
    const skipTransform = this.reflector.getAllAndOverride<boolean>(
      SKIP_TRANSFORM_KEY,
      [
        context.getHandler(),
        context.getClass(),
      ],
    )

    if (skipTransform || context.getType() !== 'http') {
      return next.handle()
    }

    const http = context.switchToHttp()
    const request = http.getRequest<TracedRequest>()
    const response = http.getResponse<Response>()

    return next.handle().pipe(
      map((data) => {
        if (response.headersSent || data instanceof StreamableFile) {
          return data
        }

        return {
          code: ErrorCode.OK,
          message: 'success',
          data: (data ?? null) as T,
          requestId: RequestContext.getRequestId() ?? request.requestId ?? '',
          timestamp: new Date().toISOString(),
        }
      }),
    )
  }
}
