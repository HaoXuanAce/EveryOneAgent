import type { NestInterceptor } from '@nestjs/common'
import type { Response } from 'express'
import type { Observable } from 'rxjs'
import type { TracedRequest } from '../middlewares/request-id.middleware'
import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,

} from '@nestjs/common'
import { tap } from 'rxjs'

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP')

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle()
    }

    const http = context.switchToHttp()
    const request = http.getRequest<TracedRequest>()
    const response = http.getResponse<Response>()
    const startedAt = Date.now()

    const method = request.method
    const path = request.originalUrl || request.url
    const ip = request.ip

    return next.handle().pipe(
      tap({
        next: () => {
          this.logger.log({
            method,
            path,
            statusCode: response.statusCode,
            durationMs: Date.now() - startedAt,
            ip,
          })
        },
        error: () => {
          this.logger.debug({
            method,
            path,
            status: 'failed',
            durationMs: Date.now() - startedAt,
            ip,
          })
        },
      }),
    )
  }
}
