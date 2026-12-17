import type { AppConfig } from './config'
import { REQUEST_ID_HEADER } from '@everyone-agent/shared'
import { ConfigService } from '@nestjs/config'
import { NestFactory } from '@nestjs/core'
import { AppModule } from './app.module'
import { AppLogger } from './infrastructure/logger'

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
    origin: config.corsOrigins.includes('*')
      ? true
      : config.corsOrigins,
    credentials: true,
    exposedHeaders: [REQUEST_ID_HEADER],
  })

  app.enableShutdownHooks()

  await app.listen(config.port)

  const prefixPath = config.apiPrefix
    ? `/${config.apiPrefix}`
    : ''
  logger.log(
    `Server listening on http://localhost:${config.port}${prefixPath} [${config.nodeEnv}] (jsonLog=${config.logJson})`,
    'Bootstrap',
  )
}

void bootstrap()
