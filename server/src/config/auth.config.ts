import { registerAs } from '@nestjs/config'

export interface AuthConfig {
  accessSecret: string
  refreshSecret: string
  accessTtlSec: number
  refreshTtlSec: number
}

export const authConfig = registerAs('auth', (): AuthConfig => ({
  accessSecret: process.env.JWT_ACCESS_SECRET!,
  refreshSecret: process.env.JWT_REFRESH_SECRET!,
  accessTtlSec: Number(process.env.JWT_ACCESS_TTL_SEC),
  refreshTtlSec: Number(process.env.JWT_REFRESH_TTL_SEC),
}))
