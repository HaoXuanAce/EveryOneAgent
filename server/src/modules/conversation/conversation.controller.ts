import type { AuthUser } from '../../common'
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Query,
} from '@nestjs/common'
import { CurrentUser } from '../../common'
import {
  ListConversationsQueryDto,
  UpdateConversationRequestDto,
  UpdateFeedbackRequestDto,
} from './conversation.dto'
import { ConversationService } from './conversation.service'

@Controller('conversations')
export class ConversationController {
  constructor(private readonly conversationService: ConversationService) {}

  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListConversationsQueryDto,
  ) {
    return this.conversationService.listByUser(user.userId, query)
  }

  @Get(':id/messages')
  listMessages(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    return this.conversationService.listMessages(id, user.userId)
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateConversationRequestDto,
  ) {
    return this.conversationService.update(id, user.userId, dto)
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.conversationService.remove(id, user.userId)
  }

  @Patch(':id/messages/:messageId/feedback')
  updateFeedback(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('messageId') messageId: string,
    @Body() dto: UpdateFeedbackRequestDto,
  ) {
    return this.conversationService.updateMessageFeedback(
      id,
      messageId,
      user.userId,
      dto.feedback,
    )
  }
}
