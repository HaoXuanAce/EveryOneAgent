import { z } from 'zod'

export const ApprovalDecisionActionSchema = z.enum([
  'approve',
  'reject',
  'modify',
])

export const ApprovalDecisionItemSchema = z.object({
  action: ApprovalDecisionActionSchema,
  comment: z.string().trim().max(2000).optional(),
  modifications: z.record(z.string(), z.unknown()).optional(),
})

/**
 * 适配 LangGraph v1.8 并行多中断恢复协议：
 * 按 { [interruptId]: decision } 精确映射每个挂起节点
 */
export const ResumeInterruptDtoSchema = z.object({
  threadId: z.string().min(1, 'threadId 不能为空'),
  decisions: z
    .record(z.string().min(1), ApprovalDecisionItemSchema)
    .refine(map => Object.keys(map).length > 0, {
      message: '至少需要提供一条审批决策',
    }),
})

export type ApprovalDecisionAction = z.infer<
  typeof ApprovalDecisionActionSchema
>
export type ApprovalDecisionItem = z.infer<typeof ApprovalDecisionItemSchema>
export type ResumeInterruptDto = z.infer<typeof ResumeInterruptDtoSchema>
