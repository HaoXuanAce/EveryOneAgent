import type { UserRole } from '@everyone-agent/shared'
import type { CanActivate, ExecutionContext } from '@nestjs/common'
import type { AuthenticatedRequest } from '../decorators/current-user.decorator'
import { ErrorCode, UserRoleEnum } from '@everyone-agent/shared'
import { HttpStatus, Injectable } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { ROLES_KEY } from '../decorators/roles.decorator'
import { BusinessException } from '../filters/business.exception'

@Injectable()
export class RbacGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') {
      return true
    }

    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(
      ROLES_KEY,
      [
        context.getHandler(),
        context.getClass(),
      ],
    )

    if (!requiredRoles || requiredRoles.length === 0) {
      return true
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>()
    const user = request.user

    if (!user) {
      throw new BusinessException({
        code: ErrorCode.UNAUTHORIZED,
        message: '用户未认证',
        httpStatus: HttpStatus.UNAUTHORIZED,
      })
    }

    if (
      user.role === UserRoleEnum.ADMIN
      || requiredRoles.includes(user.role)
    ) {
      return true
    }

    throw new BusinessException({
      code: ErrorCode.FORBIDDEN,
      message: '当前角色无权执行该操作',
      httpStatus: HttpStatus.FORBIDDEN,
    })
  }
}
