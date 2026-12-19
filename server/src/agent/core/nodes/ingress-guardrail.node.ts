import type { BaseMessage } from '@langchain/core/messages'
import type { SecurityGuardService } from '../../../infra/ai'
import {
  AIMessage,

  HumanMessage,
} from '@langchain/core/messages'

export function createIngressGuardrailNode(securityGuard: SecurityGuardService) {
  return (state: { messages: BaseMessage[] }) => {
    const lastHuman = [...state.messages]
      .reverse()
      .find(msg => HumanMessage.isInstance(msg))!

    const check = securityGuard.inspectPromptInjection(String(lastHuman.content))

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
  }
}
