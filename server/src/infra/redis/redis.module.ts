import { Global, Module } from '@nestjs/common'
import { ChatRunStreamService } from './chat-run-stream.service'
import { ConversationLockService } from './conversation-lock.service'
import { RedisService } from './redis.service'

@Global()
@Module({
  providers: [RedisService, ConversationLockService, ChatRunStreamService],
  exports: [RedisService, ConversationLockService, ChatRunStreamService],
})
export class RedisModule {}
