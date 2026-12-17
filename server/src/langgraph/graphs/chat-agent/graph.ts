import { UserRoleEnum } from '@everyone-agent/shared'
import {
  AIMessage,
  HumanMessage,
  SystemMessage,
} from '@langchain/core/messages'
import { END, START, StateGraph } from '@langchain/langgraph'
import { Injectable } from '@nestjs/common'
import { trimMessagesAtomically } from '../../nodes/context/context-trimmer'
import { inspectPromptInjection } from '../../nodes/guardrails/prompt-injection.guard'
import { PostgresCheckpointerService } from '../../persistence/checkpointer/postgres-checkpointer.service'
import { buildChatSystemPrompt } from '../../prompts/system/chat-system.prompt'
import { LlmFactoryService } from '../../providers/llm/llm-factory.service'
import {
  ChatContextSchema,
  ChatInputSchema,
  ChatOutputSchema,
  ChatStateSchema,
} from './state'

export const CHAT_GRAPH_NODES = {
  GUARD_INPUT: 'guardInput',
  CALL_MODEL: 'callModel',
} as const

/**
 * P1 通用对话主图（严格遵循 LangGraph.js v1.8+ 现代规范）：
 * - StateSchema + MessagesValue + UntrackedValue + 三层 DTO 隔离
 * - setNodeDefaults 统一配置重试策略与超时保护
 * - guardInput（防提示词注入） -> 条件路由 -> callModel（原子裁剪历史副本 + 真实 ChatOpenAI）
 * - PostgresSaver 生产级状态持久化
 */
@Injectable()
export class ChatAgentGraphService {
  public readonly graph

  constructor(
    private readonly llmFactory: LlmFactoryService,
    private readonly checkpointer: PostgresCheckpointerService,
  ) {
    this.graph = this.buildAndCompile()
  }

  private buildAndCompile() {
    const workflow = new StateGraph({
      state: ChatStateSchema,
      input: ChatInputSchema,
      output: ChatOutputSchema,
      context: ChatContextSchema,
    })
      .addNode(CHAT_GRAPH_NODES.GUARD_INPUT, (state) => {
        const lastHuman = [...state.messages]
          .reverse()
          .find(msg => HumanMessage.isInstance(msg))

        const text
          = typeof lastHuman?.content === 'string'
            ? lastHuman.content
            : ''
        const check = inspectPromptInjection(text)

        if (!check.safe) {
          return {
            blocked: true,
            blockReason: check.reason,
            messages: [
              new AIMessage(
                '抱歉，当前输入触发了安全护栏策略（疑似提示词注入或越权指令），无法继续执行。请调整提问方式后重试。',
              ),
            ],
          }
        }

        return {
          blocked: false,
          blockReason: undefined,
        }
      })
      .addNode(CHAT_GRAPH_NODES.CALL_MODEL, async (state, runtime) => {
        const ctx = runtime.context
        const modelId = ctx?.modelId ?? this.llmFactory.defaultModel
        const userRole = ctx?.userRole ?? UserRoleEnum.USER
        const deepThink = ctx?.deepThink ?? false
        const webSearch = ctx?.webSearch ?? false

        const model = this.llmFactory.createChatModel({
          modelId,
          streaming: true,
        })

        const systemPrompt = buildChatSystemPrompt({
          userRole,
          deepThink,
          webSearch,
        })

        // 红线 #4：仅裁剪发给 LLM 的副本，严禁破坏 Checkpoint 中保存的完整历史
        const trimmedHistory = trimMessagesAtomically(
          state.messages,
          this.llmFactory.maxInputTokens,
        )

        const response = await model.invoke(
          [
            new SystemMessage(systemPrompt),
            ...trimmedHistory,
          ],
          { signal: runtime.signal },
        )

        return {
          messages: [response],
        }
      })
      .addEdge(START, CHAT_GRAPH_NODES.GUARD_INPUT)
      .addConditionalEdges(
        CHAT_GRAPH_NODES.GUARD_INPUT,
        state => (state.blocked ? END : CHAT_GRAPH_NODES.CALL_MODEL),
        [CHAT_GRAPH_NODES.CALL_MODEL, END],
      )
      .addEdge(CHAT_GRAPH_NODES.CALL_MODEL, END)
      .setNodeDefaults({
        retryPolicy: {
          maxAttempts: 2,
          initialInterval: 500,
          backoffFactor: 2,
        },
        timeout: 90_000,
      })

    return workflow.compile({
      checkpointer: this.checkpointer.saver,
    })
  }
}
