import type { SendChatMessage, SseEvent } from '@everyone-agent/shared'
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

  /**
   * 处理一次流式对话请求：
   * 建/查会话 -> 抢占会话锁 -> 保存用户消息 -> 开启 SSE -> 订阅 LangGraph 流并实时推送 -> 落库助手回复 -> 释放锁
   */
  async streamReply(params: {
    user: AuthUser
    dto: SendChatMessage
    requestId: string
    res: Response
  }): Promise<void> {
    const { user, dto, requestId, res } = params

    // 1. 确认会话：传了 threadId 就校验归属，没传就用首条消息前 28 字自动建新会话
    const thread = await this.threadsService.ensureThread({
      threadId: dto.threadId,
      userId: user.userId,
      prompt: dto.content,
    })

    // 2. 抢占 Redis 会话级分布式锁（同会话并发提问直接抛 409，此时尚未切 SSE 响应头）
    const lock = await this.threadLock.acquire(thread.id)

    try {
      // 3. 先把用户消息持久化到数据库，保证历史记录不丢
      await this.threadsService.appendMessage({
        conversationId: thread.id,
        role: 'user',
        content: dto.content,
        attachments: dto.attachments,
      })

      // 4. 设置 SSE 响应头并立即 flush，告诉浏览器/Nginx 关闭缓冲、进入长连接流模式
      res.status(HttpStatus.OK)
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
      res.setHeader('Cache-Control', 'no-cache, no-transform')
      res.setHeader('Connection', 'keep-alive')
      res.setHeader('X-Accel-Buffering', 'no')
      res.flushHeaders()

      const abortController = new AbortController()
      // 边推边累加完整正文与思考过程，流结束后统一入库
      let assistantContent = ''
      let assistantReasoning = ''
      let reasoningDurationMs: number | undefined

      // 按标准 SSE 帧格式（id + data + 空行）写出单条事件
      const writeFrame = (frame: SseEvent) => {
        if (res.writableEnded) {
          return
        }
        res.write(`id: ${frame.id}\ndata: ${JSON.stringify(frame)}\n\n`)
      }

      // 5. 启动 LangGraph 主图，得到 RxJS 事件流（meta / reasoning / token / done / error）
      const stream$ = this.sseAdapter.toSseObservable({
        threadId: thread.id,
        prompt: dto.content,
        signal: abortController.signal,
        context: {
          userId: user.userId,
          userRole: user.role,
          tenantId: user.tenantId,
          requestId,
        },
      })

      // 6. 订阅事件流直到正常结束、出错或客户端主动断连
      await new Promise<void>((resolve) => {
        // 防止 error / complete / close 多次触发 resolve
        let settled = false
        const finish = () => {
          if (settled) {
            return
          }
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
              `会话流式推送异常 (threadId=${thread.id})`,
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

        // 监听客户端断连（如点「停止生成」或关页）：立刻 abort 取消大模型请求并退订止损
        res.on('close', () => {
          if (!res.writableEnded) {
            abortController.abort()
            subscription.unsubscribe()
            finish()
          }
        })
      })

      // 7. 把已生成的助手回复（含中途停止前已输出的部分）写入数据库并关闭 HTTP 流
      if (assistantContent.trim().length > 0) {
        await this.threadsService.appendMessage({
          conversationId: thread.id,
          role: 'assistant',
          content: assistantContent,
          reasoning: assistantReasoning || undefined,
          reasoningDurationMs,
        })
      }

      if (!res.writableEnded) {
        res.end()
      }
    }
    finally {
      // 8. 无论成功、报错还是用户中断，最终必须释放 Redis 会话锁
      await lock.release()
    }
  }
}
