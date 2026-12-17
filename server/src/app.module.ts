import type { MiddlewareConsumer, NestModule } from '@nestjs/common'
import {

  Module,

} from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { CommonModule, RequestIdMiddleware } from './common'
import {
  appConfig,
  authConfig,
  databaseConfig,
  llmConfig,
  redisConfig,
  validateEnv,
} from './config'
import { DatabaseModule } from './infrastructure/database'
import { LoggerModule } from './infrastructure/logger'
import { RedisModule } from './infrastructure/redis'
import { LangGraphModule } from './langgraph'
import { AuthModule } from './modules/auth'
import { ChatModule } from './modules/chat'
import { ConversationModule } from './modules/conversation'

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      expandVariables: true,
      load: [
        appConfig,
        databaseConfig,
        redisConfig,
        authConfig,
        llmConfig,
      ],
      validate: validateEnv,
    }),
    LoggerModule,
    DatabaseModule,
    RedisModule,
    CommonModule,
    AuthModule,
    LangGraphModule,
    ConversationModule,
    ChatModule,
  ],
  controllers: [],
  providers: [],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware).forRoutes('*path')
  }
}
