import type { DatabaseConfig } from '../../../config'
import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres'
import { Injectable } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { PostgresService } from '../../../infrastructure/database'

/**
 * 生产级 PostgresSaver 适配器（遵守红线 #15）：
 * - 复用 NestJS 全局 pg.Pool 连接池
 * - 表初始化由独立迁移脚本 `server/migrations/setup-langgraph-tables.ts` 执行，不在请求链路中调用 setup()
 */
@Injectable()
export class PostgresCheckpointerService {
  public readonly saver: PostgresSaver

  constructor(pg: PostgresService, configService: ConfigService) {
    const dbConfig = configService.getOrThrow<DatabaseConfig>('database')
    this.saver = new PostgresSaver(pg.pool, undefined, {
      schema: dbConfig.checkpointSchema,
    })
  }
}
