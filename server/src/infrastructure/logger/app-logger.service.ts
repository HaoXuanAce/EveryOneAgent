import type { LogLevel } from '@nestjs/common'
import type { AppConfig } from '../../config/app.config'
import { ConsoleLogger } from '@nestjs/common'
import { RequestContext } from '../../common/utils/request-context'

/**
 * 基于 NestJS 11 原生 ConsoleLogger 的生产级结构化日志：
 * - 生产环境 / Docker：自动开启原生 `json: true` 单行 JSON 日志（零第三方依赖）
 * - 开发环境：彩色易读日志，自动附带当前请求的 requestId
 */
export class AppLogger extends ConsoleLogger {
  constructor(config: Pick<AppConfig, 'logJson' | 'logLevels'>) {
    super({
      json: config.logJson,
      colors: !config.logJson,
      timestamp: !config.logJson,
      logLevels: config.logLevels,
      compact: true,
    })
  }

  protected override getJsonLogObject(
    message: unknown,
    options: {
      context: string
      logLevel: LogLevel
      writeStreamType?: 'stdout' | 'stderr'
      errorStack?: unknown
    },
  ) {
    const base = super.getJsonLogObject(message, options)
    const requestId = RequestContext.getRequestId()

    return {
      ...base,
      service: 'everyone-agent-server',
      ...(requestId
        ? { requestId }
        : {}),
    }
  }

  protected override formatContext(context: string): string {
    const requestId = RequestContext.getRequestId()
    const label = requestId
      ? `${context} | req:${requestId}`
      : context
    return super.formatContext(label)
  }
}
