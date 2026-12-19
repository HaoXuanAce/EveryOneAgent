import type { OnModuleInit } from '@nestjs/common'
import type { AppConfig, DatabaseConfig } from '../../config'
import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres'
import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { PostgresService } from '../database'

@Injectable()
export class CheckpointerProvider implements OnModuleInit {
  private readonly logger = new Logger(CheckpointerProvider.name)
  public readonly saver: PostgresSaver
  private readonly isProduction: boolean

  constructor(
    private readonly pg: PostgresService,
    configService: ConfigService,
  ) {
    const appCfg = configService.getOrThrow<AppConfig>('app')
    const dbCfg = configService.getOrThrow<DatabaseConfig>('database')
    this.isProduction = appCfg.isProduction
    this.saver = new PostgresSaver(pg.pool, undefined, {
      schema: dbCfg.checkpointSchema,
    })
  }

  async onModuleInit(): Promise<void> {
    // 本地开发期免手动跑迁移，自动启用 pgvector 扩展并初始化 LangGraph 状态表；
    // 生产环境必须跳过，由独立部署脚本 `pnpm db:migrate` 执行防多实例并发建表冲突。
    if (this.isProduction)
      return

    try {
      await this.pg.query('CREATE EXTENSION IF NOT EXISTS vector')
      await this.saver.setup()
      this.logger.log(
        'Dev mode: pgvector extension and LangGraph PostgresSaver tables are ready',
      )
    }
    catch (err) {
      this.logger.warn(
        `Failed to auto-setup LangGraph tables in dev mode: ${err instanceof Error
          ? err.message
          : String(err)}`,
      )
    }
  }
}
