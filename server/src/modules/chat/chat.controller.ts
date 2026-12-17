import type { SseEventFrame } from '@everyone-agent/shared'
import type { Response } from 'express'
import type { AuthenticatedRequest, AuthUser } from '../../common'
import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Logger,
  Post,
  Req,
  Res,
} from '@nestjs/common'
import {

  CurrentUser,
  RequestContext,
  SkipTransform,
} from '../../common'
import { ThreadLockService } from '../../infrastructure/redis'
import { ChatRunnerService } from '../../langgraph'
import { ConversationService } from '../conversation'
import { SendChatRequestDto } from './chat.dto'

@Controller('chat')
export class ChatController {
  private readonly logger = new Logger(ChatController.name)

  constructor(
    private readonly chatRunner: ChatRunnerService,
    private readonly conversationService: ConversationService,
    private readonly threadLock: ThreadLockService,
  ) {}

  /**
   * 生产级 POST SSE 流式对话接口：
   * 1. Zod v4 全局管道校验入参
   * 2. Redis 同 thread_id 分布式锁（并发冲突直接返回 HTTP 409）
   * 3. RxJS Observable<SseEventFrame> 驱动流式输出
   * 4. 客户端断连立即触发 AbortController 止损并释放 Redis 锁
   */
  @Post('stream')
  @HttpCode(HttpStatus.OK)
  @SkipTransform()
  async stream(
    @CurrentUser() user: AuthUser,
    @Body() dto: SendChatRequestDto,
    @Req() req: AuthenticatedRequest,
    @Res() res: Response,
  ): Promise<void> {
    const conversation = await this.conversationService.ensureConversation({
      threadId: dto.threadId,
      userId: user.userId,
      prompt: dto.content,
      modelId: dto.modelId,
    })

    // 抢占同 thread_id 分布式锁（失败直接抛 409，尚未写入 SSE 响应头）
    const lock = await this.threadLock.acquire(conversation.id)

    try {
      await this.conversationService.appendMessage({
        conversationId: conversation.id,
        role: 'user',
        content: dto.content,
        attachments: dto.attachments,
        modelId: dto.modelId,
      })

      res.status(HttpStatus.OK)
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
      res.setHeader('Cache-Control', 'no-cache, no-transform')
      res.setHeader('Connection', 'keep-alive')
      res.setHeader('X-Accel-Buffering', 'no')
      res.flushHeaders()

      const abortController = new AbortController()
      let eventSeq = 0
      let assistantContent = ''
      let assistantReasoning = ''
      let reasoningDurationMs: number | undefined

      const writeFrame = (frame: SseEventFrame) => {
        if (res.writableEnded)
          return
        eventSeq++
        res.write(`id: ${eventSeq}\ndata: ${JSON.stringify(frame)}\n\n`)
      }

      const stream$ = this.chatRunner.streamChat({
        threadId: conversation.id,
        prompt: dto.content,
        signal: abortController.signal,
        context: {
          userId: user.userId,
          userRole: user.role,
          tenantId: user.tenantId,
          modelId: dto.modelId,
          webSearch: dto.webSearch,
          deepThink: dto.deepThink,
          requestId: RequestContext.getRequestId() ?? req.requestId,
        },
      })

      await new Promise<void>((resolve) => {
        let settled = false
        const finish = () => {
          if (settled)
            return
          settled = true
          resolve()
        }

        const subscription = stream$.subscribe({
          next: (frame) => {
            if (frame.type === 'delta') {
              assistantContent += frame.content
            }
            else if (frame.type === 'reasoning_delta') {
              assistantReasoning += frame.content
            }
            else if (frame.type === 'reasoning_done') {
              reasoningDurationMs = frame.durationMs
            }
            writeFrame(frame)
          },
          error: (err: unknown) => {
            this.logger.error(
              `SSE stream error for thread=${conversation.id}`,
              err instanceof Error
                ? err.stack
                : String(err),
            )
            finish()
          },
          complete: () => {
            finish()
          },
        })

        // 监听客户端断连（如点击「停止生成」或关闭标签页）
        res.on('close', () => {
          if (!res.writableEnded) {
            abortController.abort()
            subscription.unsubscribe()
            finish()
          }
        })
      })

      if (assistantContent.trim().length > 0) {
        await this.conversationService.appendMessage({
          conversationId: conversation.id,
          role: 'assistant',
          content: assistantContent,
          reasoning: assistantReasoning || undefined,
          reasoningDurationMs,
          modelId: dto.modelId,
        })
      }

      if (!res.writableEnded) {
        res.end()
      }
    }
    finally {
      await lock.release()
    }
  }
}
