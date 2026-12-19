import type { SseEvent } from '@everyone-agent/shared'

export type MessageRole = 'user' | 'assistant' | 'system'

export interface ChatAttachment {
  id: string
  name: string
  size: number
  type: string
}

export interface ToolCallTrace {
  id: string
  name: string
  status: 'running' | 'done' | 'error'
  summary?: string
}

export interface ChatMessage {
  id: string
  role: MessageRole
  content: string
  reasoning?: string
  reasoningDurationMs?: number
  toolCalls?: ToolCallTrace[]
  attachments?: ChatAttachment[]
  feedback?: 'up' | 'down' | null
  createdAt: number
  isStreaming?: boolean
}

export interface ChatConversation {
  id: string
  title: string
  messages: ChatMessage[]
  pinned: boolean
  createdAt: number
  updatedAt: number
}

export type ThemeMode = 'light' | 'dark'

export type StreamChunkEvent = SseEvent
