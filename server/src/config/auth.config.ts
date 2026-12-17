import { registerAs } from '@nestjs/config'

export interface AuthConfig {
  accessSecret: string
  refreshSecret: string
  accessTtlSec: number
  refreshTtlSec: number
}

export const authConfig = registerAs('auth', (): AuthConfig => ({
  accessSecret:
    process.env.JWT_ACCESS_SECRET
    ?? 'dev-only-access-secret-please-override-in-prod',
  refreshSecret:
    process.env.JWT_REFRESH_SECRET
    ?? 'dev-only-refresh-secret-please-override-in-prod',
  accessTtlSec: Number(process.env.JWT_ACCESS_TTL_SEC ?? 900),
  refreshTtlSec: Number(process.env.JWT_REFRESH_TTL_SEC ?? 604800),
}))
