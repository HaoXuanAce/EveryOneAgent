import type { AppConfig, DatabaseConfig } from '../../config'
import { Global, Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { TypeOrmModule } from '@nestjs/typeorm'
import { PostgresService } from './postgres.service'

@Global()
@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const appCfg = configService.getOrThrow<AppConfig>('app')
        const dbCfg = configService.getOrThrow<DatabaseConfig>('database')

        return {
          type: 'postgres' as const,
          url: dbCfg.url,
          autoLoadEntities: true,
          // 本地开发自动同步 Entity 表结构；生产环境强制关闭，改走独立迁移脚本
          synchronize: !appCfg.isProduction,
          logging: appCfg.isProduction
            ? ['error']
            : ['error', 'warn'],
          extra: {
            max: dbCfg.poolMax,
            idleTimeoutMillis: 30_000,
            connectionTimeoutMillis: 5_000,
            statement_timeout: 15_000,
          },
        }
      },
    }),
  ],
  providers: [PostgresService],
  exports: [TypeOrmModule, PostgresService],
})
export class DatabaseModule {}
