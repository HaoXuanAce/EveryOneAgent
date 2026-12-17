import type { ChatAttachmentDto, ConversationMessage, ConversationSummary, ListConversationsQuery, UpdateConversationDto } from '@everyone-agent/shared'
import { randomUUID } from 'node:crypto'
import {

  ErrorCode,

} from '@everyone-agent/shared'
import { HttpStatus, Injectable } from '@nestjs/common'
import { BusinessException } from '../../common'
import { PostgresService } from '../../infrastructure/database'

interface ConversationRow {
  id: string
  user_id: string
  title: string
  model_id: string
  pinned: boolean
  created_at: Date
  updated_at: Date
}

interface MessageRow {
  id: string
  conversation_id: string
  role: 'user' | 'assistant' | 'system'
  content: string
  reasoning: string | null
  reasoning_duration_ms: number | null
  attachments: ChatAttachmentDto[] | null
  model_id: string | null
  feedback: 'up' | 'down' | null
  created_at: Date
}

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
export class ConversationService {
  constructor(private readonly pg: PostgresService) {}

  async listByUser(
    userId: string,
    query: ListConversationsQuery,
  ): Promise<ConversationSummary[]> {
    const params: unknown[] = [userId]
    let where = 'WHERE user_id = $1'

    if (query.keyword) {
      params.push(`%${query.keyword}%`)
      where += ` AND title ILIKE $${params.length}`
    }

    params.push(query.limit)

    const { rows } = await this.pg.query<ConversationRow>(
      `SELECT id, user_id, title, model_id, pinned, created_at, updated_at
       FROM conversations
       ${where}
       ORDER BY pinned DESC, updated_at DESC
       LIMIT $${params.length}`,
      params,
    )

    return rows.map(row => this.toSummary(row))
  }

  async findOwnedOrThrow(
    conversationId: string,
    userId: string,
  ): Promise<ConversationSummary> {
    const { rows } = await this.pg.query<ConversationRow>(
      `SELECT id, user_id, title, model_id, pinned, created_at, updated_at
       FROM conversations
       WHERE id = $1 AND user_id = $2
       LIMIT 1`,
      [conversationId, userId],
    )

    const row = rows[0]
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
    threadId?: string
    userId: string
    prompt: string
    modelId: string
  }): Promise<ConversationSummary> {
    if (params.threadId) {
      const existing = await this.findOwnedOrThrow(params.threadId, params.userId)
      if (existing.modelId !== params.modelId) {
        await this.pg.query(
          'UPDATE conversations SET model_id = $1, updated_at = NOW() WHERE id = $2',
          [params.modelId, existing.id],
        )
        return {
          ...existing,
          modelId: params.modelId,
          updatedAt: Date.now(),
        }
      }
      return existing
    }

    const id = `conv_${randomUUID()}`
    const trimmed = params.prompt.trim()
    const title
      = trimmed.length > 28
        ? `${trimmed.slice(0, 28)}…`
        : trimmed || '新对话'

    const { rows } = await this.pg.query<ConversationRow>(
      `INSERT INTO conversations (id, user_id, title, model_id)
       VALUES ($1, $2, $3, $4)
       RETURNING id, user_id, title, model_id, pinned, created_at, updated_at`,
      [
        id,
        params.userId,
        title,
        params.modelId,
      ],
    )

    return this.toSummary(rows[0]!)
  }

  async update(
    conversationId: string,
    userId: string,
    dto: UpdateConversationDto,
  ): Promise<ConversationSummary> {
    await this.findOwnedOrThrow(conversationId, userId)

    const sets: string[] = []
    const params: unknown[] = []

    if (dto.title !== undefined) {
      params.push(dto.title.trim())
      sets.push(`title = $${params.length}`)
    }
    if (dto.pinned !== undefined) {
      params.push(dto.pinned)
      sets.push(`pinned = $${params.length}`)
    }

    if (sets.length === 0) {
      return this.findOwnedOrThrow(conversationId, userId)
    }

    params.push(conversationId, userId)
    const { rows } = await this.pg.query<ConversationRow>(
      `UPDATE conversations
       SET ${sets.join(', ')}, updated_at = NOW()
       WHERE id = $${params.length - 1} AND user_id = $${params.length}
       RETURNING id, user_id, title, model_id, pinned, created_at, updated_at`,
      params,
    )

    return this.toSummary(rows[0]!)
  }

  async remove(conversationId: string, userId: string): Promise<{ deleted: true }> {
    const result = await this.pg.query(
      'DELETE FROM conversations WHERE id = $1 AND user_id = $2',
      [conversationId, userId],
    )

    if (!result.rowCount) {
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

    const { rows } = await this.pg.query<MessageRow>(
      `SELECT id, conversation_id, role, content, reasoning, reasoning_duration_ms,
              attachments, model_id, feedback, created_at
       FROM messages
       WHERE conversation_id = $1
       ORDER BY created_at ASC`,
      [conversationId],
    )

    return rows.map(row => this.toMessage(row))
  }

  async appendMessage(input: AppendMessageInput): Promise<ConversationMessage> {
    const id = `msg_${randomUUID()}`

    const { rows } = await this.pg.query<MessageRow>(
      `INSERT INTO messages (
         id, conversation_id, role, content, reasoning, reasoning_duration_ms, attachments, model_id
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, conversation_id, role, content, reasoning, reasoning_duration_ms,
                 attachments, model_id, feedback, created_at`,
      [
        id,
        input.conversationId,
        input.role,
        input.content,
        input.reasoning ?? null,
        input.reasoningDurationMs ?? null,
        input.attachments && input.attachments.length > 0
          ? JSON.stringify(input.attachments)
          : null,
        input.modelId ?? null,
      ],
    )

    await this.pg.query(
      'UPDATE conversations SET updated_at = NOW() WHERE id = $1',
      [input.conversationId],
    )

    return this.toMessage(rows[0]!)
  }

  async updateMessageFeedback(
    conversationId: string,
    messageId: string,
    userId: string,
    feedback: 'up' | 'down' | null,
  ): Promise<{ updated: true }> {
    await this.findOwnedOrThrow(conversationId, userId)
    await this.pg.query(
      `UPDATE messages
       SET feedback = $1
       WHERE id = $2 AND conversation_id = $3`,
      [feedback, messageId, conversationId],
    )
    return { updated: true }
  }

  private toSummary(row: ConversationRow): ConversationSummary {
    return {
      id: row.id,
      title: row.title,
      modelId: row.model_id,
      pinned: row.pinned,
      createdAt: new Date(row.created_at).getTime(),
      updatedAt: new Date(row.updated_at).getTime(),
    }
  }

  private toMessage(row: MessageRow): ConversationMessage {
    return {
      id: row.id,
      conversationId: row.conversation_id,
      role: row.role,
      content: row.content,
      ...(row.reasoning
        ? { reasoning: row.reasoning }
        : {}),
      ...(row.reasoning_duration_ms !== null
        ? { reasoningDurationMs: row.reasoning_duration_ms }
        : {}),
      ...(row.attachments && row.attachments.length > 0
        ? { attachments: row.attachments }
        : {}),
      ...(row.model_id
        ? { modelId: row.model_id }
        : {}),
      feedback: row.feedback,
      createdAt: new Date(row.created_at).getTime(),
    }
  }
}
