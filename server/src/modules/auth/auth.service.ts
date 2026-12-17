import type { AuthTokensResponse, LoginDto, RefreshTokenDto, RegisterDto, UserProfile, UserRole } from '@everyone-agent/shared'
import type { AuthConfig } from '../../config'
import { randomUUID } from 'node:crypto'
import {

  ErrorCode,

  UserRoleEnum,
} from '@everyone-agent/shared'
import { HttpStatus, Injectable } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { JwtService } from '@nestjs/jwt'
import { BusinessException } from '../../common'
import { PostgresService } from '../../infrastructure/database'
import { hashPassword, sha256Hex, verifyPassword } from './password.util'

interface UserRow {
  id: string
  email: string
  password_hash: string
  display_name: string
  role: UserRole
  tenant_id: string
}

interface RefreshTokenRow {
  id: string
  user_id: string
  expires_at: Date
  revoked_at: Date | null
}

interface RefreshJwtPayload {
  sub: string
  jti: string
  type: 'refresh'
}

@Injectable()
export class AuthService {
  private readonly authCfg: AuthConfig

  constructor(
    private readonly pg: PostgresService,
    private readonly jwtService: JwtService,
    configService: ConfigService,
  ) {
    this.authCfg = configService.getOrThrow<AuthConfig>('auth')
  }

  async register(dto: RegisterDto): Promise<AuthTokensResponse> {
    const email = dto.email.trim().toLowerCase()
    const existing = await this.pg.query<{ id: string }>(
      'SELECT id FROM users WHERE email = $1 LIMIT 1',
      [email],
    )

    if (existing.rowCount && existing.rowCount > 0) {
      throw new BusinessException({
        code: ErrorCode.CONFLICT,
        message: '该邮箱已被注册',
        httpStatus: HttpStatus.CONFLICT,
      })
    }

    const userId = `usr_${randomUUID()}`
    const passwordHash = await hashPassword(dto.password)

    const { rows } = await this.pg.query<UserRow>(
      `INSERT INTO users (id, email, password_hash, display_name, role, tenant_id)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, email, password_hash, display_name, role, tenant_id`,
      [
        userId,
        email,
        passwordHash,
        dto.displayName.trim(),
        UserRoleEnum.USER,
        'default',
      ],
    )

    const user = rows[0]!
    return this.issueTokenPair(user)
  }

  async login(dto: LoginDto): Promise<AuthTokensResponse> {
    const email = dto.email.trim().toLowerCase()
    const { rows } = await this.pg.query<UserRow>(
      `SELECT id, email, password_hash, display_name, role, tenant_id
       FROM users
       WHERE email = $1
       LIMIT 1`,
      [email],
    )

    const user = rows[0]
    if (!user) {
      throw new BusinessException({
        code: ErrorCode.UNAUTHORIZED,
        message: '邮箱或密码错误',
        httpStatus: HttpStatus.UNAUTHORIZED,
      })
    }

    const ok = await verifyPassword(dto.password, user.password_hash)
    if (!ok) {
      throw new BusinessException({
        code: ErrorCode.UNAUTHORIZED,
        message: '邮箱或密码错误',
        httpStatus: HttpStatus.UNAUTHORIZED,
      })
    }

    return this.issueTokenPair(user)
  }

  async refresh(dto: RefreshTokenDto): Promise<AuthTokensResponse> {
    let payload: RefreshJwtPayload
    try {
      payload = await this.jwtService.verifyAsync<RefreshJwtPayload>(
        dto.refreshToken,
        { secret: this.authCfg.refreshSecret },
      )
      if (payload.type !== 'refresh' || !payload.sub) {
        throw new Error('Invalid refresh token')
      }
    }
    catch {
      throw new BusinessException({
        code: ErrorCode.UNAUTHORIZED,
        message: '刷新令牌无效或已过期，请重新登录',
        httpStatus: HttpStatus.UNAUTHORIZED,
      })
    }

    const tokenHash = sha256Hex(dto.refreshToken)
    const { rows: tokenRows } = await this.pg.query<RefreshTokenRow>(
      `SELECT id, user_id, expires_at, revoked_at
       FROM refresh_tokens
       WHERE token_hash = $1
       LIMIT 1`,
      [tokenHash],
    )

    const storedToken = tokenRows[0]
    if (
      !storedToken
      || storedToken.revoked_at !== null
      || new Date(storedToken.expires_at).getTime() <= Date.now()
    ) {
      throw new BusinessException({
        code: ErrorCode.UNAUTHORIZED,
        message: '刷新令牌已失效，请重新登录',
        httpStatus: HttpStatus.UNAUTHORIZED,
      })
    }

    // Rotate refresh token: revoke old token immediately
    await this.pg.query(
      'UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = $1',
      [storedToken.id],
    )

    const { rows: userRows } = await this.pg.query<UserRow>(
      `SELECT id, email, password_hash, display_name, role, tenant_id
       FROM users
       WHERE id = $1
       LIMIT 1`,
      [storedToken.user_id],
    )

    const user = userRows[0]
    if (!user) {
      throw new BusinessException({
        code: ErrorCode.UNAUTHORIZED,
        message: '用户不存在',
        httpStatus: HttpStatus.UNAUTHORIZED,
      })
    }

    return this.issueTokenPair(user)
  }

  async logout(refreshToken?: string): Promise<{ loggedOut: true }> {
    if (refreshToken) {
      const tokenHash = sha256Hex(refreshToken)
      await this.pg.query(
        'UPDATE refresh_tokens SET revoked_at = NOW() WHERE token_hash = $1 AND revoked_at IS NULL',
        [tokenHash],
      )
    }
    return { loggedOut: true }
  }

  async getProfile(userId: string): Promise<UserProfile> {
    const { rows } = await this.pg.query<UserRow>(
      `SELECT id, email, password_hash, display_name, role, tenant_id
       FROM users
       WHERE id = $1
       LIMIT 1`,
      [userId],
    )

    const user = rows[0]
    if (!user) {
      throw new BusinessException({
        code: ErrorCode.NOT_FOUND,
        message: '用户不存在',
        httpStatus: HttpStatus.NOT_FOUND,
      })
    }

    return this.toProfile(user)
  }

  private toProfile(row: UserRow): UserProfile {
    return {
      id: row.id,
      email: row.email,
      displayName: row.display_name,
      role: row.role,
      tenantId: row.tenant_id,
    }
  }

  private async issueTokenPair(user: UserRow): Promise<AuthTokensResponse> {
    const tokenId = `rt_${randomUUID()}`

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(
        {
          sub: user.id,
          email: user.email,
          displayName: user.display_name,
          role: user.role,
          tenantId: user.tenant_id,
          type: 'access',
        },
        {
          secret: this.authCfg.accessSecret,
          expiresIn: this.authCfg.accessTtlSec,
        },
      ),
      this.jwtService.signAsync(
        {
          sub: user.id,
          jti: tokenId,
          type: 'refresh',
        },
        {
          secret: this.authCfg.refreshSecret,
          expiresIn: this.authCfg.refreshTtlSec,
        },
      ),
    ])

    const expiresAt = new Date(Date.now() + this.authCfg.refreshTtlSec * 1000)
    await this.pg.query(
      `INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at)
       VALUES ($1, $2, $3, $4)`,
      [
        tokenId,
        user.id,
        sha256Hex(refreshToken),
        expiresAt,
      ],
    )

    return {
      accessToken,
      refreshToken,
      expiresIn: this.authCfg.accessTtlSec,
      user: this.toProfile(user),
    }
  }
}
