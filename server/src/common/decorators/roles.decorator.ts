import type { UserRole } from '@everyone-agent/shared'
import { SetMetadata } from '@nestjs/common'

export const ROLES_KEY = 'roles'

/**
 * 声明接口所需 RBAC 角色（共享自 @everyone-agent/shared）
 */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles)
