import type { ChatAttachmentDto, SseEventFrame } from '@everyone-agent/shared'
import { streamSseRequest } from '@/core/sse/stream-client'

export interface StreamChatParams {
  threadId?: string
  prompt: string
  modelId: string
  webSearch: boolean
  deepThink: boolean
  attachments?: ChatAttachmentDto[]
  signal: AbortSignal
  lastEventId?: string
  onEvent: (event: SseEventFrame, eventId?: string) => void
}

/**
 * 真实 NestJS + LangGraph POST SSE 流式对话接口
 */
export async function streamChatCompletion(
  params: StreamChatParams,
): Promise<void> {
  await streamSseRequest({
    url: '/api/chat/stream',
    body: {
      ...(params.threadId
        ? { threadId: params.threadId }
        : {}),
      content: params.prompt,
      modelId: params.modelId,
      webSearch: params.webSearch,
      deepThink: params.deepThink,
      attachments: params.attachments ?? [],
    },
    signal: params.signal,
    lastEventId: params.lastEventId,
    onEvent: params.onEvent,
  })
}
