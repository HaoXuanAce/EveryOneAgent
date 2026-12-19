// Constants
export { ErrorCode, type ErrorCodeValue } from './constants/error-codes.js'
export { LAST_EVENT_ID_HEADER, REQUEST_ID_HEADER } from './constants/headers.js'

// Enums
export { USER_ROLES, type UserRole, UserRoleEnum, UserRoleSchema } from './enums/rbac.enum.js'

// Zod v4 Schemas & Types
export {
  ApproveResumeDecisionSchema,
  EditResumeDecisionSchema,
  InterruptResumeDecisionSchema,
  RejectResumeDecisionSchema,
  ResumeInterruptSchema,
  SelectResumeDecisionSchema,
} from './schemas/approval.schema.js'
export {
  type AuthTokens,
  AuthTokensSchema,
  type Login,
  LoginSchema,
  type RefreshToken,
  RefreshTokenSchema,
  type Register,
  RegisterSchema,
  type UserProfile,
  UserProfileSchema,
} from './schemas/auth.schema.js'
export {
  type ChatAttachment,
  ChatAttachmentSchema,
  type ConversationMessage,
  ConversationMessageSchema,
  type ConversationSummary,
  ConversationSummarySchema,
  type ListConversationsQuery,
  ListConversationsQuerySchema,
  MessageFeedbackSchema,
  type SendChatMessage,
  SendChatMessageSchema,
  type UpdateConversation,
  UpdateConversationSchema,
} from './schemas/chat.schema.js'
export { ForkCheckpointSchema } from './schemas/fork.schema.js'

// Shared Protocol & Common Types (split by domain)
export * from './types/index.js'
