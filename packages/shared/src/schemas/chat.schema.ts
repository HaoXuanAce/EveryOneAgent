import { z } from 'zod'

export const ChatAttachmentSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(255),
  size: z.number().int().nonnegative(),
  type: z.string().min(1).max(128),
  fileKey: z.string().optional(),
})

export const SendChatMessageSchema = z.object({
  conversationId: z.string().min(1).optional(),
  content: z.string().trim().min(1, '消息内容不能为空').max(32000),
  attachments: z.array(ChatAttachmentSchema).max(10).default([]),
})

export const UpdateConversationSchema = z.object({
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
  attachments: z.array(ChatAttachmentSchema).optional(),
  feedback: MessageFeedbackSchema.optional(),
  createdAt: z.number().int(),
})

export type ChatAttachment = z.infer<typeof ChatAttachmentSchema>
export type SendChatMessage = z.infer<typeof SendChatMessageSchema>
export type UpdateConversation = z.infer<typeof UpdateConversationSchema>
export type ListConversationsQuery = z.infer<typeof ListConversationsQuerySchema>
export type ConversationSummary = z.infer<typeof ConversationSummarySchema>
export type ConversationMessage = z.infer<typeof ConversationMessageSchema>
