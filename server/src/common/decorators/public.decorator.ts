import { SetMetadata } from '@nestjs/common'

export const IS_PUBLIC_KEY = 'is_public'

/**
 * 标记为公开接口，跳过全局鉴权守卫
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true)
