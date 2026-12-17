import { z } from 'zod'

/**
 * LangGraph Time Travel 会话分叉请求 DTO
 */
export const ForkThreadDtoSchema = z.object({
  checkpointId: z.string().min(1, 'checkpointId 不能为空'),
  editedMessage: z.string().trim().min(1).max(32000).optional(),
})

export type ForkThreadDto = z.infer<typeof ForkThreadDtoSchema>
