import type { BaseMessage } from '@langchain/core/messages'
import { AIMessage, trimMessages } from '@langchain/core/messages'

function estimateMessageTokens(message: BaseMessage): number {
  const text = typeof message.content === 'string'
    ? message.content
    : JSON.stringify(message.content)

  let cjkCount = 0
  let otherCount = 0
  for (const ch of text) {
    const code = ch.charCodeAt(0)
    if (code >= 0x4E00 && code <= 0x9FFF) {
      cjkCount++
    }
    else {
      otherCount++
    }
  }

  let toolTokens = 0
  if (AIMessage.isInstance(message) && message.tool_calls?.length) {
    toolTokens = Math.ceil(JSON.stringify(message.tool_calls).length / 3)
  }

  return Math.ceil(cjkCount * 0.75 + otherCount * 0.3) + toolTokens + 6
}

/**
 * 使用 LangChain 内置 `trimMessages` 裁剪发给模型的历史副本：
 * - `strategy: 'last'` 从最新消息往前保留
 * - `startOn: 'human'` 保证窗口以用户消息开头，避免工具调用链落单
 * - `includeSystem: true` 自动保留系统消息，`allowPartial: false` 不截断单条消息
 */
export function trimContextMessages(
  messages: BaseMessage[],
  maxTokens: number,
): Promise<BaseMessage[]> {
  return trimMessages(messages, {
    maxTokens,
    strategy: 'last',
    startOn: 'human',
    includeSystem: true,
    allowPartial: false,
    tokenCounter: msgs => msgs.reduce((sum, msg) => sum + estimateMessageTokens(msg), 0),
  })
}
