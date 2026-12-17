import type { UserRole } from '@everyone-agent/shared'
import type { ExecutionContext } from '@nestjs/common'
import type { TracedRequest } from '../middlewares/request-id.middleware'
import { createParamDecorator } from '@nestjs/common'

export interface AuthUser {
  userId: string
  email: string
  displayName: string
  role: UserRole
  tenantId: string
}

export interface AuthenticatedRequest extends TracedRequest {
  user?: AuthUser
}

export const CurrentUser = createParamDecorator(
  (field: keyof AuthUser | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>()
    const user = request.user
    return field ? user?.[field] : user
  },
)
