import type { SseEvent } from '@everyone-agent/shared'
import type { MasterContext } from '../../agent'
import { randomUUID } from 'node:crypto'
import { ErrorCode } from '@everyone-agent/shared'
import { AIMessage, AIMessageChunk, HumanMessage } from '@langchain/core/messages'
import { Injectable, Logger } from '@nestjs/common'
import { Observable } from 'rxjs'
import { MASTER_GRAPH_NODES, MasterGraphService } from '../../agent'
import { LlmFactoryService } from '../../infra/ai'

export interface StreamAgentRunInput {
  threadId: string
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
 * 将 LangGraph 状态图流式输出转换为标准 `SseEvent` RxJS 流
 */
@Injectable()
export class SseStreamAdapter {
  private readonly logger = new Logger(SseStreamAdapter.name)

  constructor(
    private readonly masterGraph: MasterGraphService,
    private readonly llmFactory: LlmFactoryService,
  ) {}

  toSseObservable(input: StreamAgentRunInput): Observable<SseEvent> {
    return new Observable<SseEvent>((subscriber) => {
      const runId = `run_${randomUUID()}`
      const messageId = `msg_${randomUUID()}`
      const internalAbort = new AbortController()
      let seq = 0

      const nextBase = () => ({
        id: String(++seq),
        threadId: input.threadId,
        timestamp: Date.now(),
      })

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
          ...nextBase(),
          type: 'meta',
          runId,
          messageId,
          requestId: input.context.requestId,
          modelId: this.llmFactory.defaultModel,
        })

        let reasoningStartedAt: number | null = null
        let reasoningClosed = false

        const stream = await this.masterGraph.graph.stream(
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

        for await (const [mode, payload] of stream) {
          if (internalAbort.signal.aborted || subscriber.closed) {
            break
          }

          if (mode === 'messages') {
            const [messageChunk, metadata] = payload as [
              unknown,
              { langgraph_node: string },
            ]

            if (metadata.langgraph_node !== MASTER_GRAPH_NODES.GENERAL_AGENT) {
              continue
            }

            const reasoningDelta = extractReasoningDelta(messageChunk)
            if (reasoningDelta) {
              if (reasoningStartedAt === null) {
                reasoningStartedAt = Date.now()
              }
              subscriber.next({
                ...nextBase(),
                type: 'reasoning_delta',
                chunk: reasoningDelta,
              })
            }

            const textDelta = extractTextDelta(messageChunk)
            if (textDelta) {
              if (reasoningStartedAt !== null && !reasoningClosed) {
                reasoningClosed = true
                subscriber.next({
                  ...nextBase(),
                  type: 'reasoning_done',
                  durationMs: Date.now() - reasoningStartedAt,
                })
              }
              subscriber.next({
                ...nextBase(),
                type: 'token',
                chunk: textDelta,
              })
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
                subscriber.next({
                  ...nextBase(),
                  type: 'token',
                  chunk: blockedText,
                })
              }
            }
          }
        }

        if (!internalAbort.signal.aborted && !subscriber.closed) {
          if (reasoningStartedAt !== null && !reasoningClosed) {
            subscriber.next({
              ...nextBase(),
              type: 'reasoning_done',
              durationMs: Date.now() - reasoningStartedAt,
            })
          }

          subscriber.next({
            ...nextBase(),
            type: 'done',
            finalStatus: 'completed',
          })
          subscriber.complete()
        }
      }

      void execute().catch((err: unknown) => {
        if (internalAbort.signal.aborted || subscriber.closed) {
          subscriber.complete()
          return
        }

        if (err instanceof Error && err.name === 'AbortError') {
          subscriber.complete()
          return
        }

        const message
          = err instanceof Error
            ? err.message
            : '智能体执行失败'
        this.logger.error(
          { threadId: input.threadId, runId, message },
          err instanceof Error
            ? err.stack
            : undefined,
        )

        subscriber.next({
          ...nextBase(),
          type: 'error',
          code: ErrorCode.AGENT_EXECUTION_ERROR,
          message,
          requestId: input.context.requestId,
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
}
