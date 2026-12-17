import { z } from 'zod'

export const ChatAttachmentDtoSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(255),
  size: z.number().int().nonnegative(),
  type: z.string().min(1).max(128),
  fileKey: z.string().optional(),
})

export const SendChatMessageDtoSchema = z.object({
  threadId: z.string().min(1).optional(),
  content: z.string().trim().min(1, '消息内容不能为空').max(32000),
  modelId: z.string().min(1).default('gpt-4o'),
  webSearch: z.boolean().default(false),
  deepThink: z.boolean().default(false),
  attachments: z.array(ChatAttachmentDtoSchema).max(10).default([]),
})

export const UpdateConversationDtoSchema = z.object({
  title: z.string().trim().min(1, '标题不能为空').max(120).optional(),
  pinned: z.boolean().optional(),
})

export const ListConversationsQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  keyword: z.string().trim().max(100).optional(),
})

export const ConversationSummarySchema = z.object({
  id: z.string(),
  title: z.string(),
  modelId: z.string(),
  pinned: z.boolean(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})

export const MessageFeedbackSchema = z.enum(['up', 'down']).nullable()

export const ConversationMessageSchema = z.object({
  id: z.string(),
  conversationId: z.string(),
  role: z.enum(['user', 'assistant', 'system']),
  content: z.string(),
  reasoning: z.string().optional(),
  reasoningDurationMs: z.number().int().nonnegative().optional(),
  attachments: z.array(ChatAttachmentDtoSchema).optional(),
  modelId: z.string().optional(),
  feedback: MessageFeedbackSchema.optional(),
  createdAt: z.number().int(),
})

export type ChatAttachmentDto = z.infer<typeof ChatAttachmentDtoSchema>
export type SendChatMessageDto = z.infer<typeof SendChatMessageDtoSchema>
export type UpdateConversationDto = z.infer<typeof UpdateConversationDtoSchema>
export type ListConversationsQuery = z.infer<typeof ListConversationsQuerySchema>
export type ConversationSummary = z.infer<typeof ConversationSummarySchema>
export type ConversationMessage = z.infer<typeof ConversationMessageSchema>
