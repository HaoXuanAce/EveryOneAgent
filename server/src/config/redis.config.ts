import { registerAs } from '@nestjs/config'

export interface RedisConfig {
  url: string
  conversationLockTtlMs: number
}

export const redisConfig = registerAs('redis', (): RedisConfig => ({
  url: process.env.REDIS_URL!,
  conversationLockTtlMs: Number(process.env.CONVERSATION_LOCK_TTL_MS),
}))
