import type { ChatAttachment } from '@everyone-agent/shared'
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm'
import { ConversationEntity } from './conversation.entity'

@Entity('messages')
@Index('idx_messages_conversation_created', ['conversationId', 'createdAt'])
export class MessageEntity {
  @PrimaryColumn({ type: 'text' })
  id!: string

  @Column({ name: 'conversation_id', type: 'text' })
  conversationId!: string

  @ManyToOne(() => ConversationEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'conversation_id' })
  conversation!: ConversationEntity

  @Column({ type: 'text' })
  role!: 'user' | 'assistant' | 'system'

  @Column({ type: 'text' })
  content!: string

  @Column({ type: 'text', nullable: true })
  reasoning!: string | null

  @Column({ name: 'reasoning_duration_ms', type: 'integer', nullable: true })
  reasoningDurationMs!: number | null

  @Column({ type: 'jsonb', nullable: true })
  attachments!: ChatAttachment[] | null

  @Column({ type: 'text', nullable: true })
  feedback!: 'up' | 'down' | null

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date
}
