import { z } from 'zod'

export const SelectResumeDecisionSchema = z.object({
  action: z.literal('select'),
  values: z.array(z.string()).min(1, '至少选择一个选项'),
  customInput: z.string().trim().max(2000).optional(),
})

export const ApproveResumeDecisionSchema = z.object({
  action: z.literal('approve'),
  comment: z.string().trim().max(2000).optional(),
})

export const EditResumeDecisionSchema = z.object({
  action: z.literal('edit'),
  editedData: z.record(z.string(), z.unknown()),
  comment: z.string().trim().max(2000).optional(),
})

export const RejectResumeDecisionSchema = z.object({
  action: z.literal('reject'),
  reason: z.string().trim().min(1, '请填写驳回原因').max(2000),
})

export const InterruptResumeDecisionSchema = z.discriminatedUnion('action', [
  SelectResumeDecisionSchema,
  ApproveResumeDecisionSchema,
  EditResumeDecisionSchema,
  RejectResumeDecisionSchema,
])

/**
 * 适配 LangGraph v1.8 并行多中断恢复协议：
 * 按 { [interruptId]: decision } 精确映射每个挂起节点
 */
export const ResumeInterruptSchema = z.object({
  conversationId: z.string().min(1, 'conversationId 不能为空'),
  decisions: z
    .record(z.string().min(1), InterruptResumeDecisionSchema)
    .refine(map => Object.keys(map).length > 0, {
      message: '至少需要提供一条审批决策',
    }),
})
