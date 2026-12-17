import { SetMetadata } from '@nestjs/common'

export const SKIP_TRANSFORM_KEY = 'skip_transform'

/**
 * 跳过全局统一响应包装（适用于 SSE 流式接口、文件下载或原生响应）
 */
export const SkipTransform = () => SetMetadata(SKIP_TRANSFORM_KEY, true)
