import type { BaseMessage } from '@langchain/core/messages'
import { AIMessage, HumanMessage, SystemMessage, ToolMessage } from '@langchain/core/messages'

function extractMessageText(message: BaseMessage): string {
  if (typeof message.content === 'string') {
    return message.content
  }
  if (Array.isArray(message.content)) {
    return message.content
      .map((block) => {
        if (typeof block === 'string') {
          return block
        }
        if (typeof block === 'object' && block !== null && 'text' in block) {
          return String((block as { text?: unknown }).text ?? '')
        }
        return JSON.stringify(block)
      })
      .join(' ')
  }
  return ''
}

export function estimateMessageTokens(message: BaseMessage): number {
  const text = extractMessageText(message)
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
 * 原子成对裁剪历史消息：
 * - `AIMessage(tool_calls)` 与紧随其后的 `ToolMessage` 绑定为不可拆分的原子单元
 * - 保证窗口以 `HumanMessage` 开头（`startOn: 'human'`）
 * - 仅返回发给 LLM 的副本，不修改 Checkpoint 中的完整历史
 */
export function trimMessagesAtomically(
  messages: readonly BaseMessage[],
  maxTokens: number,
): BaseMessage[] {
  const nonSystemMessages = messages.filter(m => !SystemMessage.isInstance(m))
  if (nonSystemMessages.length === 0) {
    return []
  }

  const groups: BaseMessage[][] = []
  let i = 0

  while (i < nonSystemMessages.length) {
    const current = nonSystemMessages[i]!
    if (
      AIMessage.isInstance(current)
      && Array.isArray(current.tool_calls)
      && current.tool_calls.length > 0
    ) {
      const group: BaseMessage[] = [current]
      i++
      while (
        i < nonSystemMessages.length
        && ToolMessage.isInstance(nonSystemMessages[i])
      ) {
        group.push(nonSystemMessages[i]!)
        i++
      }
      groups.push(group)
    }
    else {
      groups.push([current])
      i++
    }
  }

  const selectedGroups: BaseMessage[][] = []
  let usedTokens = 0

  for (let g = groups.length - 1; g >= 0; g--) {
    const group = groups[g]!
    const groupTokens = group.reduce(
      (sum, msg) => sum + estimateMessageTokens(msg),
      0,
    )

    if (usedTokens + groupTokens > maxTokens && selectedGroups.length > 0) {
      break
    }

    selectedGroups.unshift(group)
    usedTokens += groupTokens
  }

  const flattened = selectedGroups.flat()
  const firstHumanIdx = flattened.findIndex(msg => HumanMessage.isInstance(msg))
  if (firstHumanIdx > 0) {
    return flattened.slice(firstHumanIdx)
  }

  return [...flattened]
}
