import { z } from 'zod'

export const USER_ROLES = [
  'guest',
  'user',
  'legal',
  'finance',
  'manager',
  'admin',
] as const

export const UserRoleSchema = z.enum(USER_ROLES)

export type UserRole = z.infer<typeof UserRoleSchema>

export const UserRoleEnum = {
  GUEST: 'guest',
  USER: 'user',
  LEGAL: 'legal',
  FINANCE: 'finance',
  MANAGER: 'manager',
  ADMIN: 'admin',
} as const satisfies Record<string, UserRole>
