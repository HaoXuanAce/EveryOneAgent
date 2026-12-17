import { z } from 'zod'
import { UserRoleSchema } from '../enums/rbac.enum.js'

export const LoginDtoSchema = z.object({
  email: z.email('请输入有效的邮箱地址'),
  password: z.string().min(6, '密码长度至少为 6 位').max(128),
})

export const RegisterDtoSchema = z.object({
  email: z.email('请输入有效的邮箱地址'),
  password: z.string().min(8, '密码长度至少为 8 位').max(128),
  displayName: z.string().trim().min(1, '昵称不能为空').max(64),
})

export const RefreshTokenDtoSchema = z.object({
  refreshToken: z.string().min(1, 'refreshToken 不能为空'),
})

export const UserProfileSchema = z.object({
  id: z.string(),
  email: z.email(),
  displayName: z.string(),
  role: UserRoleSchema,
  tenantId: z.string().optional(),
})

export const AuthTokensResponseSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  expiresIn: z.number().int().positive(),
  user: UserProfileSchema,
})

export type LoginDto = z.infer<typeof LoginDtoSchema>
export type RegisterDto = z.infer<typeof RegisterDtoSchema>
export type RefreshTokenDto = z.infer<typeof RefreshTokenDtoSchema>
export type UserProfile = z.infer<typeof UserProfileSchema>
export type AuthTokensResponse = z.infer<typeof AuthTokensResponseSchema>
