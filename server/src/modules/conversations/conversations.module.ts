import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { AgentModule } from '../../agent'
import { ConversationsController } from './conversations.controller'
import { ConversationsService } from './conversations.service'
import { ConversationEntity } from './entities/conversation.entity'
import { MessageEntity } from './entities/message.entity'

@Module({
  imports: [
    AgentModule,
    TypeOrmModule.forFeature([ConversationEntity, MessageEntity]),
  ],
  controllers: [ConversationsController],
  providers: [ConversationsService],
  exports: [ConversationsService],
})
export class ConversationsModule {}
