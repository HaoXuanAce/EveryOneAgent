import { registerAs } from '@nestjs/config'

export interface DatabaseConfig {
  url: string
  poolMax: number
  checkpointSchema: string
}

export const databaseConfig = registerAs('database', (): DatabaseConfig => ({
  url:
    process.env.DATABASE_URL
    ?? 'postgresql://postgres:postgres@localhost:5432/everyone_agent',
  poolMax: Number(process.env.PG_POOL_MAX ?? 20),
  checkpointSchema: process.env.PG_CHECKPOINT_SCHEMA ?? 'public',
}))
