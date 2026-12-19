import { registerAs } from '@nestjs/config'

export interface DatabaseConfig {
  url: string
  poolMax: number
  checkpointSchema: string
}

export const databaseConfig = registerAs('database', (): DatabaseConfig => ({
  url: process.env.DATABASE_URL!,
  poolMax: Number(process.env.PG_POOL_MAX),
  checkpointSchema: process.env.PG_CHECKPOINT_SCHEMA!,
}))
