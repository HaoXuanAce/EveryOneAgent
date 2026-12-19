import { LoginSchema, RefreshTokenSchema, RegisterSchema } from '@everyone-agent/shared'
import { createZodDto } from '../../../common'

export class RegisterRequestDto extends createZodDto(RegisterSchema) {}
export class LoginRequestDto extends createZodDto(LoginSchema) {}
export class RefreshTokenRequestDto extends createZodDto(RefreshTokenSchema) {}
