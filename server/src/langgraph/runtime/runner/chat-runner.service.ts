import type { SseEventFrame } from '@everyone-agent/shared'
import type { ChatContext } from '../../graphs/chat-agent/state'
import { randomUUID } from 'node:crypto'
import { ErrorCode } from '@everyone-agent/shared'
import { awaitAllCallbacks } from '@langchain/core/callbacks/promises'
import {
  AIMessage,
  AIMessageChunk,
  HumanMessage,
} from '@langchain/core/messages'
import { Injectable, Logger, OnApplicationShutdown } from '@nestjs/common'
import { Observable } from 'rxjs'
import {
  CHAT_GRAPH_NODES,
  ChatAgentGraphService,
} from '../../graphs/chat-agent/graph'

export interface RunChatStreamInput {
  threadId: string
  prompt: string
  context: ChatContext
  signal?: AbortSignal
}

function extractTextDelta(chunk: unknown): string {
  if (
    !AIMessageChunk.isInstance(chunk)
    && !AIMessage.isInstance(chunk)
  ) {
    return ''
  }

  if (typeof chunk.content === 'string') {
    return chunk.content
  }

  if (Array.isArray(chunk.content)) {
    return chunk.content
      .map((part) => {
        if (typeof part === 'string')
          return part
        if (
          typeof part === 'object'
          && part !== null
          && 'type' in part
          && (part as { type?: unknown }).type === 'text'
          && 'text' in part
        ) {
          return String((part as { text?: unknown }).text ?? '')
        }
        return ''
      })
      .join('')
  }

  return ''
}

function extractReasoningDelta(chunk: unknown): string {
  if (
    !AIMessageChunk.isInstance(chunk)
    && !AIMessage.isInstance(chunk)
  ) {
    return ''
  }

  const additional = chunk.additional_kwargs as
    | Record<string, unknown>
    | undefined
  if (typeof additional?.reasoning_content === 'string') {
    return additional.reasoning_content
  }

  if (Array.isArray(chunk.content)) {
    return chunk.content
      .map((part) => {
        if (
          typeof part === 'object'
          && part !== null
          && 'type' in part
          && (part as { type?: unknown }).type === 'reasoning'
          && 'reasoning' in part
        ) {
          return String((part as { reasoning?: unknown }).reasoning ?? '')
        }
        return ''
      })
      .join('')
  }

  return ''
}

/**
 * 纯 RxJS Observable<SseEventFrame> 执行引擎：
 * - 遵守红线 #11：streamMode: ['messages', 'updates'] 严格按 metadata.langgraph_node 过滤
 * - 遵守红线 #14：订阅取消 / 客户端断连时立刻触发 AbortController 止损
 * - 遵守红线 #16：thread_id 同时写入 configurable 与 metadata；停机前刷新 LangSmith 回调
 */
@Injectable()
export class ChatRunnerService implements OnApplicationShutdown {
  private readonly logger = new Logger(ChatRunnerService.name)

  constructor(private readonly chatAgentGraph: ChatAgentGraphService) {}

  streamChat(input: RunChatStreamInput): Observable<SseEventFrame> {
    return new Observable<SseEventFrame>((subscriber) => {
      const runId = `run_${randomUUID()}`
      const internalAbort = new AbortController()

      const onExternalAbort = () => {
        internalAbort.abort()
      }

      if (input.signal) {
        if (input.signal.aborted) {
          internalAbort.abort()
        }
        else {
          input.signal.addEventListener('abort', onExternalAbort, { once: true })
        }
      }

      const execute = async () => {
        subscriber.next({
          type: 'meta',
          threadId: input.threadId,
          runId,
          requestId: input.context.requestId,
          modelId: input.context.modelId,
        })

        let reasoningStartedAt: number | null = null
        let reasoningClosed = false

        const stream = await this.chatAgentGraph.graph.stream(
          {
            messages: [
              new HumanMessage(input.prompt),
            ],
          },
          {
            streamMode: ['messages', 'updates'],
            recursionLimit: 12,
            signal: internalAbort.signal,
            context: input.context,
            configurable: {
              thread_id: input.threadId,
            },
            metadata: {
              thread_id: input.threadId,
              user_id: input.context.userId,
              user_role: input.context.userRole,
              request_id: input.context.requestId,
            },
          },
        )

        for await (const rawChunk of stream) {
          if (internalAbort.signal.aborted || subscriber.closed) {
            break
          }

          if (!Array.isArray(rawChunk) || rawChunk.length < 2) {
            continue
          }

          const [mode, payload] = rawChunk as [string, unknown]

          if (mode === 'messages' && Array.isArray(payload)) {
            const [messageChunk, metadata] = payload as [
              unknown,
              { langgraph_node?: string } | undefined,
            ]

            // 红线 #11：严格过滤只透出回答节点的流式 token
            if (metadata?.langgraph_node !== CHAT_GRAPH_NODES.CALL_MODEL) {
              continue
            }

            const reasoningDelta = extractReasoningDelta(messageChunk)
            if (reasoningDelta) {
              if (reasoningStartedAt === null) {
                reasoningStartedAt = Date.now()
              }
              subscriber.next({
                type: 'reasoning_delta',
                content: reasoningDelta,
              })
            }

            const textDelta = extractTextDelta(messageChunk)
            if (textDelta) {
              if (reasoningStartedAt !== null && !reasoningClosed) {
                reasoningClosed = true
                subscriber.next({
                  type: 'reasoning_done',
                  durationMs: Date.now() - reasoningStartedAt,
                })
              }
              subscriber.next({
                type: 'delta',
                content: textDelta,
              })
            }
          }
          else if (
            mode === 'updates'
            && typeof payload === 'object'
            && payload !== null
          ) {
            const updateMap = payload as Record<string, unknown>

            // 若安全护栏拦截，直接透出护栏提示文案
            const guardUpdate = updateMap[CHAT_GRAPH_NODES.GUARD_INPUT] as
              | { blocked?: boolean, messages?: unknown[] }
              | undefined

            if (guardUpdate?.blocked && Array.isArray(guardUpdate.messages)) {
              const last = guardUpdate.messages[guardUpdate.messages.length - 1]
              const blockedText = extractTextDelta(last)
              if (blockedText) {
                subscriber.next({ type: 'delta', content: blockedText })
              }
            }
          }
        }

        if (!internalAbort.signal.aborted && !subscriber.closed) {
          if (reasoningStartedAt !== null && !reasoningClosed) {
            subscriber.next({
              type: 'reasoning_done',
              durationMs: Date.now() - reasoningStartedAt,
            })
          }

          subscriber.next({ type: 'done' })
          subscriber.complete()
        }
      }

      void execute().catch((err: unknown) => {
        if (internalAbort.signal.aborted || subscriber.closed) {
          subscriber.complete()
          return
        }

        const isAbortError
          = err instanceof Error && err.name === 'AbortError'
        if (isAbortError) {
          subscriber.complete()
          return
        }

        const message
          = err instanceof Error
            ? err.message
            : 'Agent execution failed'
        this.logger.error(
          {
            threadId: input.threadId,
            runId,
            message,
          },
          err instanceof Error
            ? err.stack
            : undefined,
        )

        subscriber.next({
          type: 'error',
          code: ErrorCode.AGENT_EXECUTION_ERROR,
          message,
          retryable: true,
        })
        subscriber.complete()
      })

      return () => {
        internalAbort.abort()
        if (input.signal) {
          input.signal.removeEventListener('abort', onExternalAbort)
        }
      }
    })
  }

  async onApplicationShutdown(): Promise<void> {
    // 红线 #16：停机前确保所有 LangSmith / LangChain 回调刷新落盘
    await awaitAllCallbacks()
  }
}
