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

export {
  type ApprovalDecisionAction,
  ApprovalDecisionActionSchema,
  type ApprovalDecisionItem,
  ApprovalDecisionItemSchema,
  type ResumeInterruptDto,
  ResumeInterruptDtoSchema,
} from './schemas/approval.schema.js'
// Zod v4 DTO Schemas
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
export { type ForkThreadDto, ForkThreadDtoSchema } from './schemas/fork.schema.js'
// Shared Protocol & API Types
export type {
  ApiErrorResponse,
  ApiResponse,
  ErrorDetail,
} from './types/api.types.js'
export {
  SseDeltaEventSchema,
  SseDoneEventSchema,
  SseErrorEventSchema,
  type SseEventFrame,
  SseEventFrameSchema,
  SseInterruptEventSchema,
  SseMetaEventSchema,
  SseNodeProgressEventSchema,
  SseReasoningDeltaEventSchema,
  SseReasoningDoneEventSchema,
  SseToolEndEventSchema,
  SseToolStartEventSchema,
  SseUiCardEventSchema,
} from './types/sse.types.js'
