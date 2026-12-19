import type { ChatAttachmentDto } from '@everyone-agent/shared'
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm'
import { ThreadEntity } from './thread.entity'

@Entity('messages')
@Index('idx_messages_conversation_created', ['conversationId', 'createdAt'])
export class MessageEntity {
  @PrimaryColumn({ type: 'text' })
  id!: string

  @Column({ name: 'conversation_id', type: 'text' })
  conversationId!: string

  @ManyToOne(() => ThreadEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'conversation_id' })
  thread!: ThreadEntity

  @Column({ type: 'text' })
  role!: 'user' | 'assistant' | 'system'

  @Column({ type: 'text' })
  content!: string

  @Column({ type: 'text', nullable: true })
  reasoning!: string | null

  @Column({ name: 'reasoning_duration_ms', type: 'integer', nullable: true })
  reasoningDurationMs!: number | null

  @Column({ type: 'jsonb', nullable: true })
  attachments!: ChatAttachmentDto[] | null

  @Column({ name: 'model_id', type: 'text', nullable: true })
  modelId!: string | null

  @Column({ type: 'text', nullable: true })
  feedback!: 'up' | 'down' | null

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date
}
