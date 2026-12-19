import {
  LoginDtoSchema,
  RefreshTokenDtoSchema,
  RegisterDtoSchema,
} from '@everyone-agent/shared'
import { createZodDto } from '../../../common'

export class RegisterRequestDto extends createZodDto(RegisterDtoSchema) {}
export class LoginRequestDto extends createZodDto(LoginDtoSchema) {}
export class RefreshTokenRequestDto extends createZodDto(
  RefreshTokenDtoSchema,
) {}
