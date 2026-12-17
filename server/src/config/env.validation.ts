import { z } from 'zod'

const booleanFromEnv = z
  .union([
    z.boolean(),
    z.string(),
  ])
  .optional()
  .transform((val) => {
    if (typeof val === 'boolean')
      return val
    if (typeof val === 'string') {
      return ['true', '1', 'yes', 'on'].includes(val.trim().toLowerCase())
    }
    return undefined
  })

export const envSchema = z.object({
  NODE_ENV: z
    .enum([
      'development',
      'production',
      'staging',
      'test',
    ])
    .default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  API_PREFIX: z.string().default('api'),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),

  LOG_LEVEL: z
    .enum([
      'fatal',
      'error',
      'warn',
      'log',
      'debug',
      'verbose',
    ])
    .default('debug'),
  LOG_JSON: booleanFromEnv,

  DATABASE_URL: z
    .string()
    .default('postgresql://postgres:postgres@localhost:5432/everyone_agent'),
  PG_POOL_MAX: z.coerce.number().int().min(1).max(200).default(20),
  PG_CHECKPOINT_SCHEMA: z.string().min(1).default('public'),

  REDIS_URL: z.string().default('redis://localhost:6379/0'),
  THREAD_LOCK_TTL_MS: z.coerce.number().int().min(5000).max(300000).default(30000),

  JWT_ACCESS_SECRET: z
    .string()
    .min(16)
    .default('dev-only-access-secret-please-override-in-prod'),
  JWT_REFRESH_SECRET: z
    .string()
    .min(16)
    .default('dev-only-refresh-secret-please-override-in-prod'),
  JWT_ACCESS_TTL_SEC: z.coerce.number().int().min(60).default(900),
  JWT_REFRESH_TTL_SEC: z.coerce.number().int().min(300).default(604800),

  OPENAI_API_KEY: z.string().optional().default(''),
  OPENAI_BASE_URL: z.string().optional().default(''),
  OPENAI_DEFAULT_MODEL: z.string().default('gpt-4o'),
  OPENAI_TIMEOUT_MS: z.coerce.number().int().positive().default(60000),
  OPENAI_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),
  CHAT_MAX_INPUT_TOKENS: z.coerce.number().int().min(1000).default(12000),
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
