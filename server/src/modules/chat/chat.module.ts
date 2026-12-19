import { Module } from '@nestjs/common'
import { AgentModule } from '../../agent'
import { ThreadsModule } from '../threads'
import { ChatController } from './chat.controller'
import { ChatService } from './chat.service'
import { SseStreamAdapter } from './sse-stream.adapter'

@Module({
  imports: [AgentModule, ThreadsModule],
  controllers: [ChatController],
  providers: [SseStreamAdapter, ChatService],
})
export class ChatModule {}
