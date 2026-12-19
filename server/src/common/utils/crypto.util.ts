import { Buffer } from 'node:buffer'
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const scryptAsync = promisify(scrypt)
const KEY_LENGTH = 64

export async function hashPassword(plain: string): Promise<string> {
  const salt = randomBytes(16).toString('hex')
  const derived = (await scryptAsync(plain, salt, KEY_LENGTH)) as Buffer
  return `${salt}:${derived.toString('hex')}`
}

export async function verifyPassword(
  plain: string,
  stored: string,
): Promise<boolean> {
  const [salt, keyHex] = stored.split(':')
  if (!salt || !keyHex) {
    return false
  }

  const expected = Buffer.from(keyHex, 'hex')
  const derived = (await scryptAsync(plain, salt, expected.length)) as Buffer
  if (derived.length !== expected.length) {
    return false
  }

  return timingSafeEqual(derived, expected)
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}
