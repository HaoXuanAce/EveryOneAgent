import type { UserRole } from '@everyone-agent/shared'
import { UserRoleEnum } from '@everyone-agent/shared'
import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm'

@Entity('users')
export class UserEntity {
  @PrimaryColumn({ type: 'text' })
  id!: string

  @Column({ type: 'text', unique: true })
  email!: string

  @Column({ name: 'password_hash', type: 'text' })
  passwordHash!: string

  @Column({ name: 'display_name', type: 'text' })
  displayName!: string

  @Column({ type: 'text', default: UserRoleEnum.USER })
  role!: UserRole

  @Column({ name: 'tenant_id', type: 'text', default: 'default' })
  tenantId!: string

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date
}
