import type { LogLevel } from '@nestjs/common'
import { registerAs } from '@nestjs/config'

const LOG_LEVEL_HIERARCHY: LogLevel[] = [
  'fatal',
  'error',
  'warn',
  'log',
  'debug',
  'verbose',
]

function resolveLogLevels(level: LogLevel): LogLevel[] {
  return LOG_LEVEL_HIERARCHY.slice(0, LOG_LEVEL_HIERARCHY.indexOf(level) + 1)
}

export interface AppConfig {
  nodeEnv: string
  isProduction: boolean
  port: number
  apiPrefix: string
  corsOrigins: string[]
  logLevel: LogLevel
  logLevels: LogLevel[]
  logJson: boolean
}

export const appConfig = registerAs('app', (): AppConfig => {
  const nodeEnv = process.env.NODE_ENV!
  const logLevel = process.env.LOG_LEVEL as LogLevel

  return {
    nodeEnv,
    isProduction: nodeEnv === 'production',
    port: Number(process.env.PORT),
    apiPrefix: process.env.API_PREFIX!,
    corsOrigins: process.env.CORS_ORIGINS!.split(',').map(origin => origin.trim()),
    logLevel,
    logLevels: resolveLogLevels(logLevel),
    logJson: process.env.LOG_JSON === 'true',
  }
})
