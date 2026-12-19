import type { QueryResult, QueryResultRow } from 'pg'
import type { DatabaseConfig } from '../../config'
import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import pg from 'pg'

@Injectable()
export class PostgresService implements OnModuleDestroy {
  private readonly logger = new Logger(PostgresService.name)
  public readonly pool: pg.Pool

  constructor(configService: ConfigService) {
    const config = configService.getOrThrow<DatabaseConfig>('database')
    this.pool = new pg.Pool({
      connectionString: config.url,
      max: config.poolMax,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    })

    this.pool.on('error', (err) => {
      this.logger.error('Unexpected PostgreSQL pool error', err.stack)
    })
  }

  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: unknown[],
  ): Promise<QueryResult<T>> {
    return this.pool.query<T>(text, params)
  }

  async onModuleDestroy(): Promise<void> {
    this.logger.log('Closing PostgreSQL connection pool...')
    await this.pool.end()
  }
}
