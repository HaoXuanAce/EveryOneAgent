import type { Response } from 'express'
import type { AuthenticatedRequest, AuthUser } from '../../common'
import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
} from '@nestjs/common'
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
    await this.chatService.streamReply({
      user,
      dto,
      requestId: req.requestId,
      res,
    })
  }
}
