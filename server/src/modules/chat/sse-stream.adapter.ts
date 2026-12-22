import type { SseEvent } from '@everyone-agent/shared'
import type { MasterContext } from '../../agent'
import { ErrorCode } from '@everyone-agent/shared'
import { AIMessage, AIMessageChunk, HumanMessage } from '@langchain/core/messages'
import { Injectable, Logger } from '@nestjs/common'
import { MASTER_GRAPH_NODES, MasterGraphService } from '../../agent'

export interface StreamAgentRunInput {
  runId: string
  conversationId: string
  userMessageId: string
  assistantMessageId: string
  prompt: string
  context: MasterContext
  signal?: AbortSignal
}

interface ContentPart {
  type?: string
  text?: string
  reasoning?: string
}

function extractTextDelta(chunk: unknown): string {
  if (!AIMessageChunk.isInstance(chunk) && !AIMessage.isInstance(chunk)) {
    return ''
  }

  if (typeof chunk.content === 'string') {
    return chunk.content
  }

  return chunk.content
    .map((part) => {
      if (typeof part === 'string') {
        return part
      }
      const block = part as ContentPart
      return block.type === 'text'
        ? (block.text ?? '')
        : ''
    })
    .join('')
}

function extractReasoningDelta(chunk: unknown): string {
  if (!AIMessageChunk.isInstance(chunk) && !AIMessage.isInstance(chunk)) {
    return ''
  }

  const reasoning = chunk.additional_kwargs.reasoning_content
  if (typeof reasoning === 'string') {
    return reasoning
  }

  if (typeof chunk.content === 'string') {
    return ''
  }

  return chunk.content
    .map((part) => {
      if (typeof part === 'string') {
        return ''
      }
      const block = part as ContentPart
      return block.type === 'reasoning'
        ? (block.reasoning ?? '')
        : ''
    })
    .join('')
}

/**
 * 将 LangGraph 状态图原生流式输出转换为标准 `SseEvent` 异步生成器流
 */
@Injectable()
export class SseStreamAdapter {
  private readonly logger = new Logger(SseStreamAdapter.name)

  constructor(private readonly masterGraph: MasterGraphService) {}

  async* toSseStream(input: StreamAgentRunInput): AsyncGenerator<SseEvent> {
    const { runId } = input
    let seq = 0

    const nextBase = () => ({
      id: String(++seq),
      conversationId: input.conversationId,
      timestamp: Date.now(),
    })

    try {
      yield {
        ...nextBase(),
        type: 'meta',
        runId,
        userMessageId: input.userMessageId,
        messageId: input.assistantMessageId,
        requestId: input.context.requestId,
      }

      let reasoningStartedAt: number | null = null
      let reasoningClosed = false

      // LangGraph Checkpointer 协议固定使用 thread_id，此处将业务 conversationId 映射为 thread_id
      const stream = await this.masterGraph.graph.stream(
        {
          messages: [
            new HumanMessage({
              id: input.userMessageId,
              content: input.prompt,
            }),
          ],
        },
        {
          streamMode: ['messages', 'updates'],
          recursionLimit: 12,
          signal: input.signal,
          context: input.context,
          configurable: {
            thread_id: input.conversationId,
          },
          metadata: {
            thread_id: input.conversationId,
            user_id: input.context.userId,
            user_role: input.context.userRole,
            request_id: input.context.requestId,
          },
        },
      )

      for await (const [mode, payload] of stream) {
        if (input.signal?.aborted) {
          break
        }

        if (mode === 'messages') {
          const [messageChunk, metadata] = payload as [
            unknown,
            { langgraph_node: string },
          ]

          // 仅透出通用回答节点的流式输出，过滤内部路由/护栏节点
          if (metadata.langgraph_node !== MASTER_GRAPH_NODES.GENERAL_AGENT) {
            continue
          }

          const reasoningDelta = extractReasoningDelta(messageChunk)
          if (reasoningDelta) {
            if (reasoningStartedAt === null) {
              reasoningStartedAt = Date.now()
            }
            yield {
              ...nextBase(),
              type: 'reasoning_delta',
              chunk: reasoningDelta,
            }
          }

          const textDelta = extractTextDelta(messageChunk)
          if (textDelta) {
            if (reasoningStartedAt !== null && !reasoningClosed) {
              reasoningClosed = true
              yield {
                ...nextBase(),
                type: 'reasoning_done',
                durationMs: Date.now() - reasoningStartedAt,
              }
            }
            yield {
              ...nextBase(),
              type: 'token',
              chunk: textDelta,
            }
          }
        }
        else if (mode === 'updates') {
          const updateMap = payload as Record<
            string,
            { blocked?: boolean, messages?: unknown[] }
          >
          const guardUpdate = updateMap[MASTER_GRAPH_NODES.INGRESS_GUARDRAIL]

          if (guardUpdate?.blocked && guardUpdate.messages) {
            const last = guardUpdate.messages[guardUpdate.messages.length - 1]
            const blockedText = extractTextDelta(last)
            if (blockedText) {
              yield {
                ...nextBase(),
                type: 'token',
                chunk: blockedText,
              }
            }
          }
        }
      }

      if (!input.signal?.aborted) {
        if (reasoningStartedAt !== null && !reasoningClosed) {
          yield {
            ...nextBase(),
            type: 'reasoning_done',
            durationMs: Date.now() - reasoningStartedAt,
          }
        }

        yield {
          ...nextBase(),
          type: 'done',
          finalStatus: 'completed',
        }
      }
    }
    catch (err: unknown) {
      if (input.signal?.aborted) {
        return
      }
      if (err instanceof Error && err.name === 'AbortError') {
        return
      }

      const message = err instanceof Error
        ? err.message
        : '智能体执行失败'
      this.logger.error(
        { conversationId: input.conversationId, runId, message },
        err instanceof Error
          ? err.stack
          : undefined,
      )

      yield {
        ...nextBase(),
        type: 'error',
        code: ErrorCode.AGENT_EXECUTION_ERROR,
        message,
        requestId: input.context.requestId,
        retryable: true,
      }
    }
  }
}
