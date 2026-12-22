import type { Response } from 'express'
import type { AuthenticatedRequest, AuthUser } from '../../common'
import { LAST_EVENT_ID_HEADER } from '@everyone-agent/shared'
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Req, Res } from '@nestjs/common'
import { CurrentUser, SkipTransform } from '../../common'
import { ChatService } from './chat.service'
import { SendChatRequestDto } from './dto/chat.dto'

@Controller('chat')
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Post('stream')
  @HttpCode(HttpStatus.OK)
  @SkipTransform()
  async stream(
    @CurrentUser() user: AuthUser,
    @Body() dto: SendChatRequestDto,
    @Req() req: AuthenticatedRequest,
    @Res() res: Response,
  ): Promise<void> {
    const { requestId } = req
    await this.chatService.streamReply({ user, dto, requestId, res })
  }

  @Get('conversations/:conversationId/active-run')
  getActiveRun(
    @CurrentUser() user: AuthUser,
    @Param('conversationId') conversationId: string,
  ) {
    return this.chatService.getActiveRun(conversationId, user.userId)
  }

  @Get('runs/:runId/stream')
  @HttpCode(HttpStatus.OK)
  @SkipTransform()
  async resumeRun(
    @CurrentUser() user: AuthUser,
    @Param('runId') runId: string,
    @Req() req: AuthenticatedRequest,
    @Res() res: Response,
  ): Promise<void> {
    const rawLastEventId = req.headers[LAST_EVENT_ID_HEADER]
    const lastEventId = typeof rawLastEventId === 'string' && rawLastEventId.trim().length > 0
      ? rawLastEventId.trim()
      : undefined

    await this.chatService.resumeRunStream({
      runId,
      user,
      lastEventId,
      res,
    })
  }

  @Post('runs/:runId/stop')
  @HttpCode(HttpStatus.OK)
  stopRun(
    @CurrentUser() user: AuthUser,
    @Param('runId') runId: string,
  ) {
    return this.chatService.stopRun(runId, user.userId)
  }
}
