import type { ChatAttachmentDto, ConversationMessage, ConversationSummary, ListConversationsQuery, UpdateConversationDto } from '@everyone-agent/shared'
import { randomUUID } from 'node:crypto'
import {

  ErrorCode,

} from '@everyone-agent/shared'
import { HttpStatus, Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { ILike, Repository } from 'typeorm'
import { BusinessException } from '../../common'
import { MessageEntity } from './entities/message.entity'
import { ThreadEntity } from './entities/thread.entity'

export interface AppendMessageInput {
  conversationId: string
  role: 'user' | 'assistant' | 'system'
  content: string
  reasoning?: string
  reasoningDurationMs?: number
  attachments?: ChatAttachmentDto[]
  modelId?: string
}

@Injectable()
export class ThreadsService {
  constructor(
    @InjectRepository(ThreadEntity)
    private readonly threadRepo: Repository<ThreadEntity>,
    @InjectRepository(MessageEntity)
    private readonly messageRepo: Repository<MessageEntity>,
  ) {}

  async listByUser(
    userId: string,
    query: ListConversationsQuery,
  ): Promise<ConversationSummary[]> {
    const rows = await this.threadRepo.find({
      where: query.keyword
        ? {
            userId,
            title: ILike(`%${query.keyword}%`),
          }
        : { userId },
      order: {
        pinned: 'DESC',
        updatedAt: 'DESC',
      },
      take: query.limit,
    })

    return rows.map(row => this.toSummary(row))
  }

  async findOwnedOrThrow(
    threadId: string,
    userId: string,
  ): Promise<ConversationSummary> {
    const row = await this.threadRepo.findOne({
      where: { id: threadId, userId },
    })

    if (!row) {
      throw new BusinessException({
        code: ErrorCode.NOT_FOUND,
        message: '会话不存在或无权访问',
        httpStatus: HttpStatus.NOT_FOUND,
      })
    }

    return this.toSummary(row)
  }

  async ensureThread(params: {
    threadId?: string
    userId: string
    prompt: string
    modelId: string
  }): Promise<ConversationSummary> {
    if (params.threadId) {
      const existing = await this.threadRepo.findOne({
        where: { id: params.threadId, userId: params.userId },
      })
      if (!existing) {
        throw new BusinessException({
          code: ErrorCode.NOT_FOUND,
          message: '会话不存在或无权访问',
          httpStatus: HttpStatus.NOT_FOUND,
        })
      }

      if (existing.modelId !== params.modelId) {
        existing.modelId = params.modelId
        const saved = await this.threadRepo.save(existing)
        return this.toSummary(saved)
      }
      return this.toSummary(existing)
    }

    const trimmed = params.prompt.trim()
    const title
      = trimmed.length > 28
        ? `${trimmed.slice(0, 28)}…`
        : trimmed || '新对话'

    const created = this.threadRepo.create({
      id: `conv_${randomUUID()}`,
      userId: params.userId,
      title,
      modelId: params.modelId,
      pinned: false,
      graphVersion: 'v1',
    })

    const saved = await this.threadRepo.save(created)
    return this.toSummary(saved)
  }

  async update(
    threadId: string,
    userId: string,
    dto: UpdateConversationDto,
  ): Promise<ConversationSummary> {
    const entity = await this.threadRepo.findOne({
      where: { id: threadId, userId },
    })

    if (!entity) {
      throw new BusinessException({
        code: ErrorCode.NOT_FOUND,
        message: '会话不存在或无权访问',
        httpStatus: HttpStatus.NOT_FOUND,
      })
    }

    if (dto.title !== undefined) {
      entity.title = dto.title.trim()
    }
    if (dto.pinned !== undefined) {
      entity.pinned = dto.pinned
    }

    const saved = await this.threadRepo.save(entity)
    return this.toSummary(saved)
  }

  async remove(threadId: string, userId: string): Promise<{ deleted: true }> {
    const result = await this.threadRepo.delete({ id: threadId, userId })
    if (!result.affected) {
      throw new BusinessException({
        code: ErrorCode.NOT_FOUND,
        message: '会话不存在或无权删除',
        httpStatus: HttpStatus.NOT_FOUND,
      })
    }
    return { deleted: true }
  }

  async listMessages(
    threadId: string,
    userId: string,
  ): Promise<ConversationMessage[]> {
    await this.findOwnedOrThrow(threadId, userId)

    const rows = await this.messageRepo.find({
      where: { conversationId: threadId },
      order: { createdAt: 'ASC' },
    })

    return rows.map(row => this.toMessage(row))
  }

  async appendMessage(input: AppendMessageInput): Promise<ConversationMessage> {
    const entity = this.messageRepo.create({
      id: `msg_${randomUUID()}`,
      conversationId: input.conversationId,
      role: input.role,
      content: input.content,
      reasoning: input.reasoning ?? null,
      reasoningDurationMs: input.reasoningDurationMs ?? null,
      attachments:
        input.attachments && input.attachments.length > 0
          ? input.attachments
          : null,
      modelId: input.modelId ?? null,
      feedback: null,
    })

    const saved = await this.messageRepo.save(entity)
    await this.threadRepo.update(
      { id: input.conversationId },
      {
        updatedAt: new Date(),
      },
    )

    return this.toMessage(saved)
  }

  async updateMessageFeedback(
    threadId: string,
    messageId: string,
    userId: string,
    feedback: 'up' | 'down' | null,
  ): Promise<{ updated: true }> {
    await this.findOwnedOrThrow(threadId, userId)
    await this.messageRepo.update(
      { id: messageId, conversationId: threadId },
      { feedback },
    )
    return { updated: true }
  }

  private toSummary(row: ThreadEntity): ConversationSummary {
    return {
      id: row.id,
      title: row.title,
      modelId: row.modelId,
      pinned: row.pinned,
      createdAt: row.createdAt.getTime(),
      updatedAt: row.updatedAt.getTime(),
    }
  }

  private toMessage(row: MessageEntity): ConversationMessage {
    return {
      id: row.id,
      conversationId: row.conversationId,
      role: row.role,
      content: row.content,
      ...(row.reasoning
        ? { reasoning: row.reasoning }
        : {}),
      ...(row.reasoningDurationMs !== null
        ? { reasoningDurationMs: row.reasoningDurationMs }
        : {}),
      ...(row.attachments && row.attachments.length > 0
        ? { attachments: row.attachments }
        : {}),
      ...(row.modelId
        ? { modelId: row.modelId }
        : {}),
      feedback: row.feedback,
      createdAt: row.createdAt.getTime(),
    }
  }
}
