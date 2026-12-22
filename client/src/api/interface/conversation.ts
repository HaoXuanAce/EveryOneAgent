export type {
  ConversationMessage,
  ConversationSummary,
  ListConversationsQuery,
  UpdateConversation,
} from '@everyone-agent/shared'

export type MessageFeedback = 'up' | 'down' | null

export interface UpdateMessageFeedback {
  feedback: MessageFeedback
}

export interface DeleteConversationResult {
  deleted: true
}

export interface UpdateFeedbackResult {
  updated: true
}

export interface TruncateMessagesResult {
  deletedCount: number
}
