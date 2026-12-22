import type { BaseMessage } from '@langchain/core/messages'
import type { LlmFactoryService } from '../../../infra/ai'
import type { MasterContext } from '../state/master.state'
import { SystemMessage } from '@langchain/core/messages'
import { buildGeneralAgentPrompt } from '../../prompts/general-agent.prompt'
import { trimContextMessages } from '../state/context-trimmer.util'

export function createGeneralAgentNode(llmFactory: LlmFactoryService) {
  return async (
    state: { messages: BaseMessage[] },
    runtime: { context?: MasterContext, signal?: AbortSignal },
  ) => {
    const { userRole } = runtime.context!

    const model = llmFactory.createChatModel({
      streaming: true,
    })

    const systemPrompt = buildGeneralAgentPrompt({
      userRole,
    })

    const trimmedHistory = await trimContextMessages(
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
