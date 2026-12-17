import { registerAs } from '@nestjs/config'

export interface LlmConfig {
  apiKey: string
  baseUrl?: string
  defaultModel: string
  timeoutMs: number
  maxRetries: number
  maxInputTokens: number
}

export const llmConfig = registerAs('llm', (): LlmConfig => ({
  apiKey: process.env.OPENAI_API_KEY ?? '',
  baseUrl: process.env.OPENAI_BASE_URL || undefined,
  defaultModel: process.env.OPENAI_DEFAULT_MODEL ?? 'gpt-4o',
  timeoutMs: Number(process.env.OPENAI_TIMEOUT_MS ?? 60000),
  maxRetries: Number(process.env.OPENAI_MAX_RETRIES ?? 2),
  maxInputTokens: Number(process.env.CHAT_MAX_INPUT_TOKENS ?? 12000),
}))
