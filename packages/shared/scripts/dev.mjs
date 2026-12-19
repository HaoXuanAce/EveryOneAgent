import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import process from 'node:process'

mkdirSync('dist/cjs', { recursive: true })
writeFileSync('dist/cjs/package.json', JSON.stringify({ type: 'commonjs' }))

const tscBin = 'node_modules/.bin/tsc'
const watchers = [
  spawn(tscBin, [
    '-p',
    'tsconfig.json',
    '--watch',
    '--preserveWatchOutput',
  ], { stdio: 'inherit' }),
  spawn(tscBin, [
    '-p',
    'tsconfig.cjs.json',
    '--watch',
    '--preserveWatchOutput',
  ], { stdio: 'inherit' }),
]

function shutdown() {
  for (const child of watchers) {
    child.kill('SIGTERM')
  }
  process.exit(0)
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
