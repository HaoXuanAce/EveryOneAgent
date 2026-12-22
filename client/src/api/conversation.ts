import type {
  ConversationMessage,
  ConversationSummary,
  DeleteConversationResult,
  ListConversationsQuery,
  TruncateMessagesResult,
  UpdateConversation,
  UpdateFeedbackResult,
  UpdateMessageFeedback,
} from './interface/conversation'
import request from '@/utils/request'

export function getConversationList(params?: Partial<ListConversationsQuery>) {
  return request.get<ConversationSummary[]>('/conversations', { params })
}

export function getConversationMessages(conversationId: string) {
  return request.get<ConversationMessage[]>(
    `/conversations/${encodeURIComponent(conversationId)}/messages`,
  )
}

export function updateConversation(conversationId: string, data: UpdateConversation) {
  return request.patch<ConversationSummary>(
    `/conversations/${encodeURIComponent(conversationId)}`,
    data,
  )
}

export function deleteConversation(conversationId: string) {
  return request.delete<DeleteConversationResult>(
    `/conversations/${encodeURIComponent(conversationId)}`,
  )
}

export function updateMessageFeedback(
  conversationId: string,
  messageId: string,
  data: UpdateMessageFeedback,
) {
  return request.patch<UpdateFeedbackResult>(
    `/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/feedback`,
    data,
  )
}

export function truncateConversationMessages(
  conversationId: string,
  messageId: string,
) {
  return request.delete<TruncateMessagesResult>(
    `/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/truncate`,
  )
}
