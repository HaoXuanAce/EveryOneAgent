import type { AuthTokensResponse, LoginDto, RefreshTokenDto, RegisterDto, UserProfile } from '@everyone-agent/shared'
import type { AuthConfig } from '../../config'
import { randomUUID } from 'node:crypto'
import {

  ErrorCode,

  UserRoleEnum,
} from '@everyone-agent/shared'
import { HttpStatus, Injectable } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { JwtService } from '@nestjs/jwt'
import { InjectRepository } from '@nestjs/typeorm'
import { IsNull, Repository } from 'typeorm'
import {
  BusinessException,
  hashPassword,
  sha256Hex,
  verifyPassword,
} from '../../common'
import { RefreshTokenEntity } from '../users/entities/refresh-token.entity'
import { UserEntity } from '../users/entities/user.entity'

interface RefreshJwtPayload {
  sub: string
  jti: string
  type: 'refresh'
}

@Injectable()
export class AuthService {
  private readonly authCfg: AuthConfig

  constructor(
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,
    @InjectRepository(RefreshTokenEntity)
    private readonly refreshTokenRepo: Repository<RefreshTokenEntity>,
    private readonly jwtService: JwtService,
    configService: ConfigService,
  ) {
    this.authCfg = configService.getOrThrow<AuthConfig>('auth')
  }

  async register(dto: RegisterDto): Promise<AuthTokensResponse> {
    const email = dto.email.trim().toLowerCase()
    const existing = await this.userRepo.findOne({
      where: { email },
      select: { id: true },
    })

    if (existing) {
      throw new BusinessException({
        code: ErrorCode.CONFLICT,
        message: '该邮箱已被注册',
        httpStatus: HttpStatus.CONFLICT,
      })
    }

    const user = this.userRepo.create({
      id: `usr_${randomUUID()}`,
      email,
      passwordHash: await hashPassword(dto.password),
      displayName: dto.displayName.trim(),
      role: UserRoleEnum.USER,
      tenantId: 'default',
    })

    const saved = await this.userRepo.save(user)
    return this.issueTokenPair(saved)
  }

  async login(dto: LoginDto): Promise<AuthTokensResponse> {
    const email = dto.email.trim().toLowerCase()
    const user = await this.userRepo.findOne({
      where: { email },
    })

    if (!user) {
      throw new BusinessException({
        code: ErrorCode.UNAUTHORIZED,
        message: '邮箱或密码错误',
        httpStatus: HttpStatus.UNAUTHORIZED,
      })
    }

    const ok = await verifyPassword(dto.password, user.passwordHash)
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
    const storedToken = await this.refreshTokenRepo.findOne({
      where: { tokenHash },
    })

    if (
      !storedToken
      || storedToken.revokedAt !== null
      || storedToken.expiresAt.getTime() <= Date.now()
    ) {
      throw new BusinessException({
        code: ErrorCode.UNAUTHORIZED,
        message: '刷新令牌已失效，请重新登录',
        httpStatus: HttpStatus.UNAUTHORIZED,
      })
    }

    // 轮换刷新令牌：立即吊销旧令牌
    await this.refreshTokenRepo.update(
      { id: storedToken.id },
      {
        revokedAt: new Date(),
      },
    )

    const user = await this.userRepo.findOne({
      where: { id: storedToken.userId },
    })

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
      await this.refreshTokenRepo.update(
        {
          tokenHash,
          revokedAt: IsNull(),
        },
        {
          revokedAt: new Date(),
        },
      )
    }
    return { loggedOut: true }
  }

  async getProfile(userId: string): Promise<UserProfile> {
    const user = await this.userRepo.findOne({
      where: { id: userId },
    })
    if (!user) {
      throw new BusinessException({
        code: ErrorCode.NOT_FOUND,
        message: '用户不存在',
        httpStatus: HttpStatus.NOT_FOUND,
      })
    }
    return this.toProfile(user)
  }

  private toProfile(user: UserEntity): UserProfile {
    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      role: user.role,
      tenantId: user.tenantId,
    }
  }

  private async issueTokenPair(user: UserEntity): Promise<AuthTokensResponse> {
    const tokenId = `rt_${randomUUID()}`

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(
        {
          sub: user.id,
          email: user.email,
          displayName: user.displayName,
          role: user.role,
          tenantId: user.tenantId,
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

    const record = this.refreshTokenRepo.create({
      id: tokenId,
      userId: user.id,
      tokenHash: sha256Hex(refreshToken),
      expiresAt: new Date(Date.now() + this.authCfg.refreshTtlSec * 1000),
      revokedAt: null,
    })
    await this.refreshTokenRepo.save(record)

    return {
      accessToken,
      refreshToken,
      expiresIn: this.authCfg.accessTtlSec,
      user: this.toProfile(user),
    }
  }
}
