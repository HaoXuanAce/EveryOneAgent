import { z } from 'zod'

export const SseMetaEventSchema = z.object({
  type: z.literal('meta'),
  threadId: z.string(),
  runId: z.string().optional(),
  requestId: z.string().optional(),
  modelId: z.string().optional(),
})

export const SseReasoningDeltaEventSchema = z.object({
  type: z.literal('reasoning_delta'),
  content: z.string(),
})

export const SseReasoningDoneEventSchema = z.object({
  type: z.literal('reasoning_done'),
  durationMs: z.number().nonnegative(),
})

export const SseDeltaEventSchema = z.object({
  type: z.literal('delta'),
  content: z.string(),
})

export const SseToolStartEventSchema = z.object({
  type: z.literal('tool_start'),
  id: z.string(),
  name: z.string(),
  summary: z.string().optional(),
})

export const SseToolEndEventSchema = z.object({
  type: z.literal('tool_end'),
  id: z.string(),
  status: z.enum(['done', 'error']).optional(),
  summary: z.string().optional(),
})

export const SseNodeProgressEventSchema = z.object({
  type: z.literal('node_progress'),
  node: z.string(),
  status: z.enum(['started', 'completed', 'failed']),
  label: z.string().optional(),
})

export const SseInterruptEventSchema = z.object({
  type: z.literal('interrupt'),
  interruptId: z.string(),
  action: z.string(),
  payload: z.record(z.string(), z.unknown()),
})

export const SseUiCardEventSchema = z.object({
  type: z.literal('ui_card'),
  cardId: z.string(),
  cardType: z.string(),
  props: z.record(z.string(), z.unknown()),
})

export const SseDoneEventSchema = z.object({
  type: z.literal('done'),
  checkpointId: z.string().optional(),
  usage: z
    .object({
      promptTokens: z.number().int().nonnegative(),
      completionTokens: z.number().int().nonnegative(),
      totalTokens: z.number().int().nonnegative(),
    })
    .optional(),
})

export const SseErrorEventSchema = z.object({
  type: z.literal('error'),
  code: z.number().int(),
  message: z.string(),
  retryable: z.boolean().optional(),
})

export const SseEventFrameSchema = z.discriminatedUnion('type', [
  SseMetaEventSchema,
  SseReasoningDeltaEventSchema,
  SseReasoningDoneEventSchema,
  SseDeltaEventSchema,
  SseToolStartEventSchema,
  SseToolEndEventSchema,
  SseNodeProgressEventSchema,
  SseInterruptEventSchema,
  SseUiCardEventSchema,
  SseDoneEventSchema,
  SseErrorEventSchema,
])

export type SseEventFrame = z.infer<typeof SseEventFrameSchema>
