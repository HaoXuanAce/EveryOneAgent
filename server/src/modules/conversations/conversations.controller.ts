import type { AuthUser } from '../../common'
import { Body, Controller, Delete, Get, Param, Patch, Query } from '@nestjs/common'
import { CurrentUser } from '../../common'
import { ConversationsService } from './conversations.service'
import {
  ListConversationsQueryDto,
  UpdateConversationRequestDto,
  UpdateFeedbackRequestDto,
} from './dto/conversation.dto'

@Controller('conversations')
export class ConversationsController {
  constructor(private readonly conversationsService: ConversationsService) {}

  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListConversationsQueryDto,
  ) {
    return this.conversationsService.listByUser(user.userId, query)
  }

  @Get(':id/messages')
  listMessages(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    return this.conversationsService.listMessages(id, user.userId)
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateConversationRequestDto,
  ) {
    return this.conversationsService.update(id, user.userId, dto)
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.conversationsService.remove(id, user.userId)
  }

  @Patch(':id/messages/:messageId/feedback')
  updateFeedback(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('messageId') messageId: string,
    @Body() dto: UpdateFeedbackRequestDto,
  ) {
    return this.conversationsService.updateMessageFeedback(
      id,
      messageId,
      user.userId,
      dto.feedback,
    )
  }

  @Delete(':id/messages/:messageId/truncate')
  truncateFromMessage(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('messageId') messageId: string,
  ) {
    return this.conversationsService.truncateFromMessage(
      id,
      messageId,
      user.userId,
    )
  }
}
