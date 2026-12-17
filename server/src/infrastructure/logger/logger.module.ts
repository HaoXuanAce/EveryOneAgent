import type { AppConfig } from '../../config/app.config'
import { Global, Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { AppLogger } from './app-logger.service'

@Global()
@Module({
  providers: [
    {
      provide: AppLogger,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const config = configService.getOrThrow<AppConfig>('app')
        return new AppLogger(config)
      },
    },
  ],
  exports: [AppLogger],
})
export class LoggerModule {}
