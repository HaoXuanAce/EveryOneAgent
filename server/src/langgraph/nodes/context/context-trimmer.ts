import type { BaseMessage } from '@langchain/core/messages'
import {
  AIMessage,

  HumanMessage,
  SystemMessage,
  ToolMessage,
} from '@langchain/core/messages'

function extractMessageText(message: BaseMessage): string {
  if (typeof message.content === 'string')
    return message.content
  if (Array.isArray(message.content)) {
    return message.content
      .map((block) => {
        if (typeof block === 'string')
          return block
        if (typeof block === 'object' && block !== null && 'text' in block) {
          return String((block as { text?: unknown }).text ?? '')
        }
        return JSON.stringify(block)
      })
      .join(' ')
  }
  return ''
}

/**
 * 轻量 Token 估算（兼容中英文混排 + tool_calls 负载）：
 * 英文约 4 chars/token，中文约 1.5 chars/token，保守按 CJK*0.7 + ASCII*0.3 + 结构开销估算。
 */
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
 * 将历史消息按“原子块”分组（严格遵守红线 #4）：
 * - 严禁 `messages.slice(-N)` 暴力截断
 * - `AIMessage(tool_calls)` 必须与紧随其后的所有 `ToolMessage` 绑定为不可拆分的原子单元
 * - 裁剪后的窗口必须以 `HumanMessage` 开头（`startOn: 'human'` 语义）
 * - 仅返回发给 LLM 的全新副本，绝不修改 Checkpoint 中保存的原始历史
 */
export function trimMessagesAtomically(
  messages: readonly BaseMessage[],
  maxTokens: number,
): BaseMessage[] {
  const nonSystemMessages = messages.filter(m => !SystemMessage.isInstance(m))
  if (nonSystemMessages.length === 0)
    return []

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

  // Walk backwards from newest atomic group within token budget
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

  // Guarantee startOn: "human" so LLM never receives a dangling assistant/tool turn at index 0
  const firstHumanIdx = flattened.findIndex(msg => HumanMessage.isInstance(msg))
  if (firstHumanIdx > 0) {
    return flattened.slice(firstHumanIdx)
  }

  return [...flattened]
}
