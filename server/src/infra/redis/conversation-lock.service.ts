import type { RedisConfig } from '../../config'
import { randomUUID } from 'node:crypto'
import { ErrorCode } from '@everyone-agent/shared'
import { HttpStatus, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { BusinessException } from '../../common'
import { RedisService } from './redis.service'

const RENEW_LUA_SCRIPT = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("pexpire", KEYS[1], ARGV[2])
else
  return 0
end
`

const UNLOCK_LUA_SCRIPT = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
else
  return 0
end
`

export interface ConversationLockHandle {
  readonly key: string
  readonly token: string
  release: () => Promise<void>
}

@Injectable()
export class ConversationLockService {
  private readonly logger = new Logger(ConversationLockService.name)
  private readonly defaultTtlMs: number

  constructor(
    private readonly redisService: RedisService,
    configService: ConfigService,
  ) {
    const config = configService.getOrThrow<RedisConfig>('redis')
    this.defaultTtlMs = config.conversationLockTtlMs
  }

  async acquire(conversationId: string, ttlMs = this.defaultTtlMs): Promise<ConversationLockHandle> {
    const key = `lock:conversation:${conversationId}`
    const token = randomUUID()

    const acquired = await this.redisService.client.set(
      key,
      token,
      'PX',
      ttlMs,
      'NX',
    )

    if (acquired !== 'OK') {
      throw new BusinessException({
        code: ErrorCode.CONVERSATION_LOCKED,
        message: '当前会话正在生成回复，请等待完成或先停止生成',
        httpStatus: HttpStatus.CONFLICT,
      })
    }

    let released = false
    const renewIntervalMs = Math.max(1000, Math.floor(ttlMs / 3))

    const watchdog = setInterval(() => {
      if (released) {
        return
      }

      void this.redisService.client
        .eval(RENEW_LUA_SCRIPT, 1, key, token, String(ttlMs))
        .catch((err: unknown) => {
          this.logger.warn(
            `会话锁续期失败 (${key}): ${err instanceof Error
              ? err.message
              : String(err)}`,
          )
        })
    }, renewIntervalMs)

    watchdog.unref()

    const release = async (): Promise<void> => {
      if (released) {
        return
      }
      released = true
      clearInterval(watchdog)

      try {
        await this.redisService.client.eval(UNLOCK_LUA_SCRIPT, 1, key, token)
      }
      catch (err) {
        this.logger.warn(
          `会话锁释放失败 (${key}): ${err instanceof Error
            ? err.message
            : String(err)}`,
        )
      }
    }

    return { key, token, release }
  }
}
