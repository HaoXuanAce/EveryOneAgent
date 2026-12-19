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
  ListThreadsQueryDto,
  UpdateFeedbackRequestDto,
  UpdateThreadRequestDto,
} from './dto/thread.dto'
import { ThreadsService } from './threads.service'

@Controller(['threads', 'conversations'])
export class ThreadsController {
  constructor(private readonly threadsService: ThreadsService) {}

  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListThreadsQueryDto,
  ) {
    return this.threadsService.listByUser(user.userId, query)
  }

  @Get(':id/messages')
  listMessages(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    return this.threadsService.listMessages(id, user.userId)
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateThreadRequestDto,
  ) {
    return this.threadsService.update(id, user.userId, dto)
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.threadsService.remove(id, user.userId)
  }

  @Patch(':id/messages/:messageId/feedback')
  updateFeedback(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('messageId') messageId: string,
    @Body() dto: UpdateFeedbackRequestDto,
  ) {
    return this.threadsService.updateMessageFeedback(
      id,
      messageId,
      user.userId,
      dto.feedback,
    )
  }
}
