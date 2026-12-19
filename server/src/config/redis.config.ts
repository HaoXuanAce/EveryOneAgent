import { registerAs } from '@nestjs/config'

export interface RedisConfig {
  url: string
  threadLockTtlMs: number
}

export const redisConfig = registerAs('redis', (): RedisConfig => ({
  url: process.env.REDIS_URL!,
  threadLockTtlMs: Number(process.env.THREAD_LOCK_TTL_MS),
}))
