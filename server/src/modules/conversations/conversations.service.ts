import type {
  ChatAttachment,
  ConversationMessage,
  ConversationSummary,
  ListConversationsQuery,
  UpdateConversation,
} from '@everyone-agent/shared'
import { randomUUID } from 'node:crypto'
import { ErrorCode } from '@everyone-agent/shared'
import { AIMessage, HumanMessage, SystemMessage } from '@langchain/core/messages'
import { Overwrite } from '@langchain/langgraph'
import { HttpStatus, Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { ILike, In, Repository } from 'typeorm'
import { MasterGraphService } from '../../agent'
import { BusinessException } from '../../common'
import { ConversationLockService } from '../../infra/redis'
import { ConversationEntity } from './entities/conversation.entity'
import { MessageEntity } from './entities/message.entity'

export interface AppendMessageInput {
  id?: string
  conversationId: string
  role: 'user' | 'assistant' | 'system'
  content: string
  reasoning?: string
  reasoningDurationMs?: number
  attachments?: ChatAttachment[]
}

@Injectable()
export class ConversationsService {
  constructor(
    @InjectRepository(ConversationEntity)
    private readonly conversationRepo: Repository<ConversationEntity>,
    @InjectRepository(MessageEntity)
    private readonly messageRepo: Repository<MessageEntity>,
    private readonly masterGraph: MasterGraphService,
    private readonly conversationLock: ConversationLockService,
  ) {}

  async listByUser(
    userId: string,
    query: ListConversationsQuery,
  ): Promise<ConversationSummary[]> {
    const rows = await this.conversationRepo.find({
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
    conversationId: string,
    userId: string,
  ): Promise<ConversationSummary> {
    const row = await this.conversationRepo.findOne({
      where: { id: conversationId, userId },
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

  async ensureConversation(params: {
    conversationId?: string
    userId: string
    prompt: string
  }): Promise<ConversationSummary> {
    if (params.conversationId) {
      const existing = await this.conversationRepo.findOne({
        where: { id: params.conversationId, userId: params.userId },
      })
      if (!existing) {
        throw new BusinessException({
          code: ErrorCode.NOT_FOUND,
          message: '会话不存在或无权访问',
          httpStatus: HttpStatus.NOT_FOUND,
        })
      }

      return this.toSummary(existing)
    }

    const trimmed = params.prompt.trim()
    const title
      = trimmed.length > 28
        ? `${trimmed.slice(0, 28)}…`
        : trimmed || '新对话'

    const created = this.conversationRepo.create({
      id: `conv_${randomUUID()}`,
      userId: params.userId,
      title,
      pinned: false,
      graphVersion: 'v1',
    })

    const saved = await this.conversationRepo.save(created)
    return this.toSummary(saved)
  }

  async update(
    conversationId: string,
    userId: string,
    dto: UpdateConversation,
  ): Promise<ConversationSummary> {
    const entity = await this.conversationRepo.findOne({
      where: { id: conversationId, userId },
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

    const saved = await this.conversationRepo.save(entity)
    return this.toSummary(saved)
  }

  async remove(conversationId: string, userId: string): Promise<{ deleted: true }> {
    const result = await this.conversationRepo.delete({ id: conversationId, userId })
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
    conversationId: string,
    userId: string,
  ): Promise<ConversationMessage[]> {
    await this.findOwnedOrThrow(conversationId, userId)

    const rows = await this.messageRepo.find({
      where: { conversationId },
      order: { createdAt: 'ASC' },
    })

    return rows.map(row => this.toMessage(row))
  }

  async appendMessage(input: AppendMessageInput): Promise<ConversationMessage> {
    const entity = this.messageRepo.create({
      id: input.id ?? `msg_${randomUUID()}`,
      conversationId: input.conversationId,
      role: input.role,
      content: input.content,
      reasoning: input.reasoning ?? null,
      reasoningDurationMs: input.reasoningDurationMs ?? null,
      attachments:
        input.attachments && input.attachments.length > 0
          ? input.attachments
          : null,
      feedback: null,
    })

    const saved = await this.messageRepo.save(entity)
    await this.conversationRepo.update(
      { id: input.conversationId },
      {
        updatedAt: new Date(),
      },
    )

    return this.toMessage(saved)
  }

  async updateMessageFeedback(
    conversationId: string,
    messageId: string,
    userId: string,
    feedback: 'up' | 'down' | null,
  ): Promise<{ updated: true }> {
    await this.findOwnedOrThrow(conversationId, userId)
    await this.messageRepo.update(
      { id: messageId, conversationId },
      { feedback },
    )
    return { updated: true }
  }

  /**
   * 从指定消息（含该消息本身）起向后截断历史记录，并同步回滚 LangGraph Checkpointer 状态：
   * 用于「重新生成」与「编辑重发」，保证数据库、LangGraph 检查点与前端视图三方完全一致
   */
  async truncateFromMessage(
    conversationId: string,
    messageId: string,
    userId: string,
  ): Promise<{ deletedCount: number }> {
    await this.findOwnedOrThrow(conversationId, userId)
    const lock = await this.conversationLock.acquire(conversationId)

    try {
      const rows = await this.messageRepo.find({
        where: { conversationId },
        order: { createdAt: 'ASC' },
      })

      const targetIndex = rows.findIndex(row => row.id === messageId)
      if (targetIndex === -1) {
        throw new BusinessException({
          code: ErrorCode.NOT_FOUND,
          message: '目标消息不存在',
          httpStatus: HttpStatus.NOT_FOUND,
        })
      }

      const remainingRows = rows.slice(0, targetIndex)
      const idsToDelete = rows.slice(targetIndex).map(row => row.id)

      await this.messageRepo.delete({
        conversationId,
        id: In(idsToDelete),
      })

      // 将保留的历史消息转换为 LangChain 消息并用 Overwrite 覆盖 Checkpointer 状态
      // LangGraph 协议字段固定为 thread_id，此处将业务 conversationId 映射到 thread_id
      const rebuiltMessages = remainingRows.map((row) => {
        if (row.role === 'user') {
          return new HumanMessage({ id: row.id, content: row.content })
        }
        if (row.role === 'assistant') {
          return new AIMessage({ id: row.id, content: row.content })
        }
        return new SystemMessage({ id: row.id, content: row.content })
      })

      await this.masterGraph.graph.updateState(
        {
          configurable: { thread_id: conversationId },
        },
        {
          messages: new Overwrite(rebuiltMessages),
        },
      )

      await this.conversationRepo.update(
        { id: conversationId },
        {
          updatedAt: new Date(),
        },
      )

      return { deletedCount: idsToDelete.length }
    }
    finally {
      await lock.release()
    }
  }

  private toSummary(row: ConversationEntity): ConversationSummary {
    return {
      id: row.id,
      title: row.title,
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
      feedback: row.feedback,
      createdAt: row.createdAt.getTime(),
    }
  }
}
