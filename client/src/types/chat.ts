import type { SseEventFrame } from '@everyone-agent/shared'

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
  modelId?: string
  feedback?: 'up' | 'down' | null
  createdAt: number
  isStreaming?: boolean
}

export interface ChatConversation {
  id: string
  title: string
  messages: ChatMessage[]
  modelId: string
  pinned: boolean
  createdAt: number
  updatedAt: number
}

export interface ModelOption {
  id: string
  name: string
  badge?: string
  description: string
  supportsReasoning?: boolean
}

export type ThemeMode = 'light' | 'dark'

export type StreamChunkEvent = SseEventFrame
