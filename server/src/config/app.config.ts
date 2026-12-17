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

function resolveLogLevels(level: string): LogLevel[] {
  const index = LOG_LEVEL_HIERARCHY.indexOf(level as LogLevel)
  if (index === -1) {
    return ['fatal', 'error', 'warn', 'log']
  }
  return LOG_LEVEL_HIERARCHY.slice(0, index + 1)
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
  const nodeEnv = process.env.NODE_ENV ?? 'development'
  const isProduction = nodeEnv === 'production'

  const rawOrigins = process.env.CORS_ORIGINS ?? 'http://localhost:5173'
  const corsOrigins = rawOrigins
    .split(',')
    .map(origin => origin.trim())
    .filter(Boolean)

  const rawLogJson = process.env.LOG_JSON
  const logJson
    = rawLogJson !== undefined
      ? ['true', '1', 'yes', 'on'].includes(rawLogJson.toLowerCase())
      : isProduction

  const logLevel = (process.env.LOG_LEVEL
    ?? (isProduction ? 'log' : 'debug')) as LogLevel

  return {
    nodeEnv,
    isProduction,
    port: Number(process.env.PORT ?? 3000),
    apiPrefix: (process.env.API_PREFIX ?? 'api').replace(/^\/+|\/+$/g, ''),
    corsOrigins,
    logLevel,
    logLevels: resolveLogLevels(logLevel),
    logJson,
  }
})
