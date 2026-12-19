import type { SendChatMessageDto, SseEvent } from '@everyone-agent/shared'
import type { Response } from 'express'
import type { AuthUser } from '../../common'
import { HttpStatus, Injectable, Logger } from '@nestjs/common'
import { ThreadLockService } from '../../infra/redis'
import { ThreadsService } from '../threads'
import { SseStreamAdapter } from './sse-stream.adapter'

@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name)

  constructor(
    private readonly sseAdapter: SseStreamAdapter,
    private readonly threadsService: ThreadsService,
    private readonly threadLock: ThreadLockService,
  ) {}

  async streamReply(params: {
    user: AuthUser
    dto: SendChatMessageDto
    requestId: string
    res: Response
  }): Promise<void> {
    const { user, dto, requestId, res } = params

    const thread = await this.threadsService.ensureThread({
      threadId: dto.threadId,
      userId: user.userId,
      prompt: dto.content,
      modelId: dto.modelId,
    })

    const lock = await this.threadLock.acquire(thread.id)

    try {
      await this.threadsService.appendMessage({
        conversationId: thread.id,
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
      let assistantContent = ''
      let assistantReasoning = ''
      let reasoningDurationMs: number | undefined

      const writeFrame = (frame: SseEvent) => {
        if (res.writableEnded)
          return
        res.write(`id: ${frame.id}\ndata: ${JSON.stringify(frame)}\n\n`)
      }

      const stream$ = this.sseAdapter.toSseObservable({
        threadId: thread.id,
        prompt: dto.content,
        signal: abortController.signal,
        context: {
          userId: user.userId,
          userRole: user.role,
          tenantId: user.tenantId,
          modelId: dto.modelId,
          webSearch: dto.webSearch,
          deepThink: dto.deepThink,
          requestId,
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
            if (frame.type === 'token') {
              assistantContent += frame.chunk
            }
            else if (frame.type === 'reasoning_delta') {
              assistantReasoning += frame.chunk
            }
            else if (frame.type === 'reasoning_done') {
              reasoningDurationMs = frame.durationMs
            }
            writeFrame(frame)
          },
          error: (err: unknown) => {
            this.logger.error(
              `SSE stream error for thread=${thread.id}`,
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

        res.on('close', () => {
          if (!res.writableEnded) {
            abortController.abort()
            subscription.unsubscribe()
            finish()
          }
        })
      })

      if (assistantContent.trim().length > 0) {
        await this.threadsService.appendMessage({
          conversationId: thread.id,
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
