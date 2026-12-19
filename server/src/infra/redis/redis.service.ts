import type { RedisConfig } from '../../config'
import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import Redis from 'ioredis'

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name)
  public readonly client: Redis

  constructor(configService: ConfigService) {
    const config = configService.getOrThrow<RedisConfig>('redis')
    this.client = new Redis(config.url, {
      maxRetriesPerRequest: 3,
      enableReadyCheck: true,
      lazyConnect: false,
    })

    this.client.on('connect', () => {
      this.logger.log('Redis 已连接')
    })

    this.client.on('error', (err) => {
      this.logger.error(`Redis 连接异常: ${err.message}`, err.stack)
    })
  }

  async onModuleDestroy(): Promise<void> {
    this.logger.log('正在关闭 Redis 连接...')
    await this.client.quit()
  }
}
