import type { LlmConfig } from '../../../config'
import { ErrorCode } from '@everyone-agent/shared'
import { ChatOpenAI } from '@langchain/openai'
import { HttpStatus, Injectable } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { BusinessException } from '../../../common'

export interface CreateChatModelOptions {
  modelId?: string
  temperature?: number
  streaming?: boolean
}

/**
 * 生产级真实 LLM 模型工厂（禁 Mock）
 * 支持 OpenAI 官方与任意 OpenAI-Compatible 网关（通过 OPENAI_BASE_URL 配置）
 */
@Injectable()
export class LlmFactoryService {
  private readonly cfg: LlmConfig

  constructor(configService: ConfigService) {
    this.cfg = configService.getOrThrow<LlmConfig>('llm')
  }

  get defaultModel(): string {
    return this.cfg.defaultModel
  }

  get maxInputTokens(): number {
    return this.cfg.maxInputTokens
  }

  createChatModel(options: CreateChatModelOptions = {}): ChatOpenAI {
    if (!this.cfg.apiKey) {
      throw new BusinessException({
        code: ErrorCode.LLM_PROVIDER_ERROR,
        message: '后端未配置 OPENAI_API_KEY，请在 server/.env 中填入真实模型密钥',
        httpStatus: HttpStatus.SERVICE_UNAVAILABLE,
      })
    }

    const modelName = options.modelId?.trim() || this.cfg.defaultModel
    const isReasoningModel = /^o[134]/i.test(modelName)

    return new ChatOpenAI({
      apiKey: this.cfg.apiKey,
      model: modelName,
      streaming: options.streaming ?? true,
      timeout: this.cfg.timeoutMs,
      maxRetries: this.cfg.maxRetries,
      ...(isReasoningModel
        ? {}
        : { temperature: options.temperature ?? 0.7 }),
      ...(this.cfg.baseUrl
        ? {
            configuration: { baseURL: this.cfg.baseUrl },
          }
        : {}),
    })
  }
}
