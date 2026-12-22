import type { ActiveChatRun, SendChatMessage, SseEvent } from '@everyone-agent/shared'
import type { Response } from 'express'
import type { MasterContext } from '../../agent'
import type { AuthUser } from '../../common'
import type { ConversationLockHandle } from '../../infra/redis'
import { randomUUID } from 'node:crypto'
import { ErrorCode } from '@everyone-agent/shared'
import { HttpStatus, Injectable, Logger, OnModuleDestroy } from '@nestjs/common'
import { BusinessException } from '../../common'
import { ChatRunStreamService, ConversationLockService } from '../../infra/redis'
import { ConversationsService } from '../conversations'
import { SseStreamAdapter } from './sse-stream.adapter'

@Injectable()
export class ChatService implements OnModuleDestroy {
  private readonly logger = new Logger(ChatService.name)
  /** 活跃运行任务的显式中止控制器表（仅用户点停止或服务退出时中止，HTTP 断连不杀后台任务） */
  private readonly activeRunControllers = new Map<string, AbortController>()

  constructor(
    private readonly sseAdapter: SseStreamAdapter,
    private readonly conversationsService: ConversationsService,
    private readonly conversationLock: ConversationLockService,
    private readonly chatRunStream: ChatRunStreamService,
  ) {}

  onModuleDestroy(): void {
    for (const controller of this.activeRunControllers.values()) {
      controller.abort()
    }
    this.activeRunControllers.clear()
  }

  /**
   * 发起新一轮流式对话：
   * 建/查会话 -> 抢占会话锁 -> 落库用户消息 -> 注册 Redis Stream 运行态 -> 启动独立后台生产协程 -> 当前 HTTP 响应订阅消费
   */
  async streamReply(params: {
    user: AuthUser
    dto: SendChatMessage
    requestId: string
    res: Response
  }): Promise<void> {
    const { user, dto, requestId, res } = params

    // 1. 确认会话：传了 conversationId 就校验归属，没传就用首条消息前 28 字自动建新会话
    const conversation = await this.conversationsService.ensureConversation({
      conversationId: dto.conversationId,
      userId: user.userId,
      prompt: dto.content,
    })

    // 2. 抢占 Redis 会话级分布式锁（同会话并发提问直接抛 409，此时尚未切 SSE 响应头）
    const lock = await this.conversationLock.acquire(conversation.id)

    let runId: string
    try {
      // 3. 先落库用户消息，并预生成 runId 与助手消息 ID 以便全链路对齐
      const userMessage = await this.conversationsService.appendMessage({
        conversationId: conversation.id,
        role: 'user',
        content: dto.content,
        attachments: dto.attachments,
      })

      runId = `run_${randomUUID()}`
      const assistantMessageId = `msg_${randomUUID()}`

      // 4. 在 Redis 注册运行元信息与会话活跃指针
      await this.chatRunStream.createRun({
        runId,
        conversationId: conversation.id,
        userId: user.userId,
        userMessageId: userMessage.id,
        assistantMessageId,
        status: 'running',
        startedAt: Date.now(),
      })

      const runAbortController = new AbortController()
      this.activeRunControllers.set(runId, runAbortController)

      // 5. 启动与当前 HTTP 连接解耦的后台生产任务（客户端断连或 F5 刷新后仍持续写入 Redis Stream 并最终落库）
      void this.executeRunInBackground({
        runId,
        conversationId: conversation.id,
        userMessageId: userMessage.id,
        assistantMessageId,
        prompt: dto.content,
        context: {
          userId: user.userId,
          userRole: user.role,
          tenantId: user.tenantId,
          requestId,
        },
        abortController: runAbortController,
        lock,
      })
    }
    catch (err) {
      await lock.release()
      throw err
    }

    // 6. 当前 HTTP 连接作为消费者订阅 Redis Stream 推送给前端
    await this.pipeRunStreamToResponse({ runId, res })
  }

  /** 查询会话当前正在运行的后台任务（用于 F5 刷新后无缝接续） */
  async getActiveRun(conversationId: string, userId: string): Promise<ActiveChatRun | null> {
    await this.conversationsService.findOwnedOrThrow(conversationId, userId)
    const meta = await this.chatRunStream.getActiveRunByConversation(conversationId)
    if (!meta) {
      return null
    }

    return {
      runId: meta.runId,
      conversationId: meta.conversationId,
      userMessageId: meta.userMessageId,
      assistantMessageId: meta.assistantMessageId,
      status: meta.status,
      startedAt: meta.startedAt,
    }
  }

  /** 断线重连或刷新页面后，凭 runId 与可选 Last-Event-ID 续传事件流 */
  async resumeRunStream(params: {
    runId: string
    user: AuthUser
    lastEventId?: string
    res: Response
  }): Promise<void> {
    const { runId, user, lastEventId, res } = params
    const meta = await this.chatRunStream.getRunMeta(runId)

    if (!meta || meta.userId !== user.userId) {
      throw new BusinessException({
        code: ErrorCode.NOT_FOUND,
        message: '运行任务不存在或已过期',
        httpStatus: HttpStatus.NOT_FOUND,
      })
    }

    await this.pipeRunStreamToResponse({ runId, lastEventId, res })
  }

  /** 显式停止指定后台生成任务（仅用户主动点击停止时调用） */
  async stopRun(runId: string, userId: string): Promise<{ stopped: true }> {
    const meta = await this.chatRunStream.getRunMeta(runId)
    if (!meta || meta.userId !== userId) {
      throw new BusinessException({
        code: ErrorCode.NOT_FOUND,
        message: '运行任务不存在或已结束',
        httpStatus: HttpStatus.NOT_FOUND,
      })
    }

    const controller = this.activeRunControllers.get(runId)
    if (controller) {
      controller.abort()
    }

    return { stopped: true }
  }

  /**
   * 独立后台生产任务：
   * 消费 LangGraph 原生流 -> 逐帧写入 Redis Stream -> 落库助手消息 -> 标记完成并释放会话锁
   */
  private async executeRunInBackground(params: {
    runId: string
    conversationId: string
    userMessageId: string
    assistantMessageId: string
    prompt: string
    context: MasterContext
    abortController: AbortController
    lock: ConversationLockHandle
  }): Promise<void> {
    const {
      runId,
      conversationId,
      userMessageId,
      assistantMessageId,
      prompt,
      context,
      abortController,
      lock,
    } = params

    let assistantContent = ''
    let assistantReasoning = ''
    let reasoningDurationMs: number | undefined
    let finalRunStatus: 'completed' | 'failed' | 'stopped' = 'completed'
    let sawTerminalEvent = false

    try {
      const stream = this.sseAdapter.toSseStream({
        runId,
        conversationId,
        userMessageId,
        assistantMessageId,
        prompt,
        signal: abortController.signal,
        context,
      })

      for await (const frame of stream) {
        if (frame.type === 'token') {
          assistantContent += frame.chunk
        }
        else if (frame.type === 'reasoning_delta') {
          assistantReasoning += frame.chunk
        }
        else if (frame.type === 'reasoning_done') {
          reasoningDurationMs = frame.durationMs
        }
        else if (frame.type === 'done') {
          sawTerminalEvent = true
        }
        else if (frame.type === 'error') {
          sawTerminalEvent = true
          finalRunStatus = 'failed'
        }

        await this.chatRunStream.appendEvent(runId, frame)
      }

      if (abortController.signal.aborted) {
        finalRunStatus = 'stopped'
      }

      // 先落库助手消息再标记任务结束，确保 F5 刷新查询 active-run 为空时数据库已具备完整记录
      if (assistantContent.trim().length > 0) {
        await this.conversationsService.appendMessage({
          id: assistantMessageId,
          conversationId,
          role: 'assistant',
          content: assistantContent,
          reasoning: assistantReasoning || undefined,
          reasoningDurationMs,
        })
      }

      if (!sawTerminalEvent) {
        await this.chatRunStream.appendEvent(runId, {
          id: '0',
          conversationId,
          timestamp: Date.now(),
          type: 'done',
          finalStatus: abortController.signal.aborted
            ? 'aborted'
            : 'completed',
        })
      }
    }
    catch (err: unknown) {
      finalRunStatus = 'failed'
      const message = err instanceof Error
        ? err.message
        : '后台生成任务执行异常'
      this.logger.error(
        `后台生成任务异常 (runId=${runId}, conversationId=${conversationId}): ${message}`,
        err instanceof Error
          ? err.stack
          : undefined,
      )

      if (!sawTerminalEvent) {
        await this.chatRunStream
          .appendEvent(runId, {
            id: '0',
            conversationId,
            timestamp: Date.now(),
            type: 'error',
            code: ErrorCode.AGENT_EXECUTION_ERROR,
            message,
            requestId: context.requestId,
            retryable: true,
          })
          .catch(() => undefined)
      }
    }
    finally {
      this.activeRunControllers.delete(runId)
      await this.chatRunStream
        .finishRun(runId, conversationId, finalRunStatus)
        .catch((err: unknown) => {
          this.logger.warn(
            `更新运行结束状态失败 (runId=${runId}): ${err instanceof Error
              ? err.message
              : String(err)}`,
          )
        })
      await lock.release()
    }
  }

  /** 将指定 runId 的 Redis Stream 事件流以标准 SSE 协议持续写出到 HTTP 响应 */
  private async pipeRunStreamToResponse(params: {
    runId: string
    lastEventId?: string
    res: Response
  }): Promise<void> {
    const { runId, lastEventId, res } = params

    res.status(HttpStatus.OK)
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
    res.setHeader('Cache-Control', 'no-cache, no-transform')
    res.setHeader('Connection', 'keep-alive')
    res.setHeader('X-Accel-Buffering', 'no')
    res.flushHeaders()

    // 仅控制当前 HTTP 订阅连接，客户端断连时只释放 Redis XREAD 阻塞连接，不影响后台 Agent 运行
    const subscriberAbort = new AbortController()
    const handleClose = () => {
      if (!res.writableEnded) {
        subscriberAbort.abort()
      }
    }
    res.on('close', handleClose)

    const writeFrame = (frame: SseEvent) => {
      if (res.writableEnded) {
        return
      }
      res.write(`id: ${frame.id}\ndata: ${JSON.stringify(frame)}\n\n`)
    }

    try {
      const stream = this.chatRunStream.subscribeRun({
        runId,
        lastEventId,
        signal: subscriberAbort.signal,
      })

      for await (const chunk of stream) {
        if (res.writableEnded) {
          break
        }
        if (chunk.kind === 'keepalive') {
          res.write(': keepalive\n\n')
          continue
        }
        writeFrame(chunk.event)
      }
    }
    finally {
      res.off('close', handleClose)
      if (!res.writableEnded) {
        res.end()
      }
    }
  }
}
