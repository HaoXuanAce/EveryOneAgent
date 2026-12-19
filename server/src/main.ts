import type { AppConfig } from './config'
import { REQUEST_ID_HEADER } from '@everyone-agent/shared'
import { ConfigService } from '@nestjs/config'
import { NestFactory } from '@nestjs/core'
import { AppModule } from './app.module'
import { AppLogger } from './common'

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    bufferLogs: true,
  })

  const logger = app.get(AppLogger)
  app.useLogger(logger)

  const configService = app.get(ConfigService)
  const config = configService.getOrThrow<AppConfig>('app')

  if (config.apiPrefix) {
    app.setGlobalPrefix(config.apiPrefix)
  }

  app.enableCors({
    origin: true,
    credentials: true,
    exposedHeaders: [REQUEST_ID_HEADER],
  })

  app.enableShutdownHooks()

  await app.listen(config.port)

  const prefixPath = config.apiPrefix
    ? `/${config.apiPrefix}`
    : ''
  logger.log(
    `服务已启动：http://localhost:${config.port}${prefixPath} [环境=${config.nodeEnv}, JSON日志=${config.logJson}]`,
    'Bootstrap',
  )
}

void bootstrap()
