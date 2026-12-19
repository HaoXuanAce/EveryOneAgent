import type { BaseMessage } from '@langchain/core/messages'
import type { LlmFactoryService } from '../../../infra/ai'
import type { MasterContext } from '../state/master.state'
import { SystemMessage } from '@langchain/core/messages'
import { buildGeneralAgentPrompt } from '../../prompts/general-agent.prompt'
import { trimMessagesAtomically } from '../state/context-trimmer.util'

export function createGeneralAgentNode(llmFactory: LlmFactoryService) {
  return async (
    state: { messages: BaseMessage[] },
    runtime: { context?: MasterContext, signal?: AbortSignal },
  ) => {
    const { modelId, userRole, deepThink, webSearch } = runtime.context!

    const model = llmFactory.createChatModel({
      modelId,
      streaming: true,
    })

    const systemPrompt = buildGeneralAgentPrompt({
      userRole,
      deepThink,
      webSearch,
    })

    const trimmedHistory = trimMessagesAtomically(
      state.messages,
      llmFactory.maxInputTokens,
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
  }
}
