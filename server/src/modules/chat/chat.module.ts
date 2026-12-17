import { Module } from '@nestjs/common'
import { LangGraphModule } from '../../langgraph'
import { ConversationModule } from '../conversation'
import { ChatController } from './chat.controller'

@Module({
  imports: [LangGraphModule, ConversationModule],
  controllers: [ChatController],
})
export class ChatModule {}
