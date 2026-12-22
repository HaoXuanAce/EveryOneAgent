import type { MiddlewareConsumer, NestModule } from '@nestjs/common'
import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { AgentModule } from './agent'
import { CommonModule, RequestIdMiddleware } from './common'
import {
  appConfig,
  authConfig,
  databaseConfig,
  llmConfig,
  redisConfig,
  validateEnv,
} from './config'
import { AiInfraModule } from './infra/ai'
import { DatabaseModule } from './infra/database'
import { RedisModule } from './infra/redis'
import { AuthModule } from './modules/auth'
import { ChatModule } from './modules/chat'
import { ConversationsModule } from './modules/conversations'

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      expandVariables: true,
      envFilePath: [
        `.env.${process.env.NODE_ENV}.local`,
        `.env.${process.env.NODE_ENV}`,
      ],
      load: [
        appConfig,
        databaseConfig,
        redisConfig,
        authConfig,
        llmConfig,
      ],
      validate: validateEnv,
    }),
    CommonModule,
    DatabaseModule,
    RedisModule,
    AiInfraModule,
    AgentModule,
    AuthModule,
    ConversationsModule,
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
