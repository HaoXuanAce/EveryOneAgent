import { z } from 'zod'
import { UserRoleSchema } from '../enums/rbac.enum.js'

export const LoginSchema = z.object({
  email: z.email('请输入有效的邮箱地址'),
  password: z.string().min(1, '请输入密码').max(128),
})

export const RegisterSchema = z.object({
  email: z.email('请输入有效的邮箱地址'),
  password: z.string().min(1, '请输入密码').max(128),
  displayName: z.string().trim().min(1, '昵称不能为空').max(64),
})

export const RefreshTokenSchema = z.object({
  refreshToken: z.string().min(1, 'refreshToken 不能为空'),
})

export const UserProfileSchema = z.object({
  id: z.string(),
  email: z.email(),
  displayName: z.string(),
  role: UserRoleSchema,
  tenantId: z.string().optional(),
})

export const AuthTokensSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  expiresIn: z.number().int().positive(),
  user: UserProfileSchema,
})

export type Login = z.infer<typeof LoginSchema>
export type Register = z.infer<typeof RegisterSchema>
export type RefreshToken = z.infer<typeof RefreshTokenSchema>
export type UserProfile = z.infer<typeof UserProfileSchema>
export type AuthTokens = z.infer<typeof AuthTokensSchema>
