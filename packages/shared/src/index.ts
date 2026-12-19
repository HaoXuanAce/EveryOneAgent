// Constants
export {
  ErrorCode,
  type ErrorCodeValue,
} from './constants/error-codes.js'
export {
  LAST_EVENT_ID_HEADER,
  REQUEST_ID_HEADER,
} from './constants/headers.js'

// Enums
export {
  USER_ROLES,
  type UserRole,
  UserRoleEnum,
  UserRoleSchema,
} from './enums/rbac.enum.js'

// Zod v4 DTO Schemas
export {
  ApproveResumeDecisionSchema,
  EditResumeDecisionSchema,
  InterruptResumeDecisionSchema,
  RejectResumeDecisionSchema,
  ResumeInterruptDtoSchema,
  SelectResumeDecisionSchema,
} from './schemas/approval.schema.js'
export {
  type AuthTokensResponse,
  AuthTokensResponseSchema,
  type LoginDto,
  LoginDtoSchema,
  type RefreshTokenDto,
  RefreshTokenDtoSchema,
  type RegisterDto,
  RegisterDtoSchema,
  type UserProfile,
  UserProfileSchema,
} from './schemas/auth.schema.js'
export {
  type ChatAttachmentDto,
  ChatAttachmentDtoSchema,
  type ConversationMessage,
  ConversationMessageSchema,
  type ConversationSummary,
  ConversationSummarySchema,
  type ListConversationsQuery,
  ListConversationsQuerySchema,
  MessageFeedbackSchema,
  type SendChatMessageDto,
  SendChatMessageDtoSchema,
  type UpdateConversationDto,
  UpdateConversationDtoSchema,
} from './schemas/chat.schema.js'
export { ForkCheckpointDtoSchema } from './schemas/fork.schema.js'

// Shared Protocol & Common Types (split by domain)
export * from './types/index.js'
