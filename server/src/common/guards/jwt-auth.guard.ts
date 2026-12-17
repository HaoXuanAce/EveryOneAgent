import type { UserRole } from '@everyone-agent/shared'
import type { CanActivate, ExecutionContext } from '@nestjs/common'
import type { AuthConfig } from '../../config'
import type { AuthenticatedRequest } from '../decorators/current-user.decorator'
import { ErrorCode } from '@everyone-agent/shared'
import {

  HttpStatus,
  Injectable,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Reflector } from '@nestjs/core'
import { JwtService } from '@nestjs/jwt'
import { IS_PUBLIC_KEY } from '../decorators/public.decorator'
import { BusinessException } from '../exceptions/business.exception'

interface AccessTokenPayload {
  sub: string
  email: string
  displayName: string
  role: UserRole
  tenantId: string
  type: 'access'
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  private readonly accessSecret: string

  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    configService: ConfigService,
  ) {
    this.accessSecret = configService.getOrThrow<AuthConfig>('auth').accessSecret
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http')
      return true

    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ])
    if (isPublic)
      return true

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>()
    const authHeader = request.header('authorization')
    const token = authHeader?.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : undefined

    if (!token) {
      throw new BusinessException({
        code: ErrorCode.UNAUTHORIZED,
        message: '未提供有效的访问令牌',
        httpStatus: HttpStatus.UNAUTHORIZED,
      })
    }

    try {
      const payload = await this.jwtService.verifyAsync<AccessTokenPayload>(
        token,
        { secret: this.accessSecret },
      )

      if (payload.type !== 'access' || !payload.sub) {
        throw new Error('Invalid token type')
      }

      request.user = {
        userId: payload.sub,
        email: payload.email,
        displayName: payload.displayName,
        role: payload.role,
        tenantId: payload.tenantId ?? 'default',
      }
      return true
    }
    catch {
      throw new BusinessException({
        code: ErrorCode.UNAUTHORIZED,
        message: '访问令牌无效或已过期',
        httpStatus: HttpStatus.UNAUTHORIZED,
      })
    }
  }
}
