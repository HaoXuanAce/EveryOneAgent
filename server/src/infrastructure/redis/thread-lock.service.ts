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

export interface ThreadLockHandle {
  readonly key: string
  readonly token: string
  release: () => Promise<void>
}

/**
 * 生产级同 thread_id 并发分布式锁（遵守红线 #14）：
 * - SET key token PX ttl NX 抢占锁，冲突直接抛 HTTP 409 (THREAD_LOCKED)
 * - Watchdog 定时 Lua 原子续期，防止长推理过程锁过期被误抢
 * - Lua 原子校验归属后释放，防止误删他人锁
 */
@Injectable()
export class ThreadLockService {
  private readonly logger = new Logger(ThreadLockService.name)
  private readonly defaultTtlMs: number

  constructor(
    private readonly redisService: RedisService,
    configService: ConfigService,
  ) {
    const config = configService.getOrThrow<RedisConfig>('redis')
    this.defaultTtlMs = config.threadLockTtlMs
  }

  async acquire(threadId: string, ttlMs = this.defaultTtlMs): Promise<ThreadLockHandle> {
    const key = `lock:thread:${threadId}`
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
        code: ErrorCode.THREAD_LOCKED,
        message: '当前会话正在生成回复，请等待完成或先停止生成',
        httpStatus: HttpStatus.CONFLICT,
      })
    }

    let released = false
    const renewIntervalMs = Math.max(1000, Math.floor(ttlMs / 3))

    const watchdog = setInterval(() => {
      if (released)
        return

      void this.redisService.client
        .eval(RENEW_LUA_SCRIPT, 1, key, token, String(ttlMs))
        .catch((err: unknown) => {
          this.logger.warn(
            `Failed to renew thread lock ${key}: ${err instanceof Error
              ? err.message
              : String(err)}`,
          )
        })
    }, renewIntervalMs)

    // Avoid keeping Node process alive solely because of a dangling timer
    watchdog.unref()

    const release = async (): Promise<void> => {
      if (released)
        return
      released = true
      clearInterval(watchdog)

      try {
        await this.redisService.client.eval(UNLOCK_LUA_SCRIPT, 1, key, token)
      }
      catch (err) {
        this.logger.warn(
          `Failed to release thread lock ${key}: ${err instanceof Error
            ? err.message
            : String(err)}`,
        )
      }
    }

    return { key, token, release }
  }
}
