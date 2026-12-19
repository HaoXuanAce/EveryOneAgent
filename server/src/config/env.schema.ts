import { z } from 'zod'

const booleanFromEnv = z
  .enum(['true', 'false'])
  .transform(val => val === 'true')

export const envSchema = z.object({
  NODE_ENV: z.enum([
    'development',
    'production',
    'staging',
    'test',
  ]),
  PORT: z.coerce.number().int().min(1).max(65535),
  API_PREFIX: z.string(),
  CORS_ORIGINS: z.string().min(1),

  LOG_LEVEL: z.enum([
    'fatal',
    'error',
    'warn',
    'log',
    'debug',
    'verbose',
  ]),
  LOG_JSON: booleanFromEnv,

  DATABASE_URL: z.string().min(1),
  PG_POOL_MAX: z.coerce.number().int().min(1).max(200),
  PG_CHECKPOINT_SCHEMA: z.string().min(1),

  REDIS_URL: z.string().min(1),
  THREAD_LOCK_TTL_MS: z.coerce.number().int().min(5000).max(300000),

  JWT_ACCESS_SECRET: z.string().min(16),
  JWT_REFRESH_SECRET: z.string().min(16),
  JWT_ACCESS_TTL_SEC: z.coerce.number().int().min(60),
  JWT_REFRESH_TTL_SEC: z.coerce.number().int().min(300),

  OPENAI_API_KEY: z.string().default(''),
  OPENAI_BASE_URL: z.string().default(''),
  OPENAI_DEFAULT_MODEL: z.string().min(1),
  OPENAI_TIMEOUT_MS: z.coerce.number().int().positive(),
  OPENAI_MAX_RETRIES: z.coerce.number().int().min(0).max(5),
  CHAT_MAX_INPUT_TOKENS: z.coerce.number().int().min(1000),
})

export type EnvConfig = z.infer<typeof envSchema>

export function validateEnv(config: Record<string, unknown>): EnvConfig {
  const result = envSchema.safeParse(config)
  if (!result.success) {
    const details = result.error.issues
      .map(issue => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ')
    throw new Error(`Invalid environment configuration: ${details}`)
  }
  return result.data
}
