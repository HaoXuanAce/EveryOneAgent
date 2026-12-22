import { z } from 'zod'

/**
 * LangGraph Time Travel 会话分叉请求校验 Schema（与 `ForkCheckpoint` 对应）
 */
export const ForkCheckpointSchema = z.object({
  conversationId: z.string().min(1, 'conversationId 不能为空'),
  checkpointId: z.string().min(1, 'checkpointId 不能为空'),
  asNode: z.string().min(1).optional(),
  patchValues: z.record(z.string(), z.unknown()).optional(),
  reason: z.string().trim().max(2000).optional(),
})
