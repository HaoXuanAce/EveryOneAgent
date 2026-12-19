import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm'
import { UserEntity } from '../../users/entities/user.entity'

@Entity('conversations')
@Index('idx_conversations_user_updated', ['userId', 'pinned', 'updatedAt'])
export class ThreadEntity {
  @PrimaryColumn({ type: 'text' })
  id!: string

  @Column({ name: 'user_id', type: 'text' })
  userId!: string

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: UserEntity

  @Column({ type: 'text' })
  title!: string

  @Column({ name: 'model_id', type: 'text', default: 'gpt-4o' })
  modelId!: string

  @Column({ type: 'boolean', default: false })
  pinned!: boolean

  @Column({ name: 'graph_version', type: 'text', default: 'v1' })
  graphVersion!: string

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date
}
