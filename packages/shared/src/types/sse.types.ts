/**
 * @fileoverview 前后端共享的 SSE 流式事件协议（13 种具名事件 + `SseEvent` 总联合类型）
 *
 * 所有事件均继承 `SseBaseEvent`，前端解析 JSON 后通过 `switch (event.type)` 即可 100% 精准类型推导。
 */

import type { CapabilitySource, TokenUsage } from './common.types.js'
import type { InterruptPayload } from './interrupt.types.js'
import type { CitationItem, UiBlockPayload } from './ui-block.types.js'

/** 会话当前活跃运行任务元信息（用于刷新页面续传与断线重连） */
export interface ActiveChatRun {
  /** 本次 Agent 执行唯一运行 ID */
  runId: string
  /** 所属会话 ID */
  conversationId: string
  /** 本轮用户消息 ID */
  userMessageId: string
  /** 本轮助手回复消息 ID */
  assistantMessageId: string
  /** 当前运行状态 */
  status: 'running' | 'completed' | 'failed' | 'stopped'
  /** 启动时间戳（Unix 毫秒） */
  startedAt: number
}

/** 所有 SSE 事件共享的基础字段 */
export interface SseBaseEvent {
  /** 单调递增事件 ID（如 Redis Stream ID `"1700000000000-0"` 或序号 `"1"`），用于 `Last-Event-ID` 断线续传 */
  id: string
  /** 所属会话唯一 ID */
  conversationId: string
  /** 事件产生的 Unix 毫秒时间戳 */
  timestamp?: number
}

/** 1) 首包元信息事件：新会话建立后立即返回关键标识 */
export interface SseMetaEvent extends SseBaseEvent {
  /** 事件类型标识 */
  type: 'meta'
  /** 本次 Agent 执行的唯一运行 ID */
  runId: string
  /** 本条用户消息在数据库中的唯一 ID */
  userMessageId: string
  /** 本条 AI 回复消息在数据库中的唯一 ID */
  messageId: string
  /** 全链路追踪请求 ID（对应 `x-request-id`，便于排查日志） */
  requestId?: string
}

/** 2) 执行步骤与节点进度事件（如“检索知识库 → 分析资料 → 生成回答”） */
export interface SseNodeProgressEvent extends SseBaseEvent {
  /** 事件类型标识 */
  type: 'node_progress'
  /** 当前正在执行的 LangGraph 节点名 */
  node: string
  /** 当前节点执行状态 */
  status: 'running' | 'completed' | 'failed'
  /** 同一轮对话内的进度分组标识，用于在多轮对话中原地更新而不互相覆盖 */
  groupId?: string
  /** 展示给用户的中文友好步骤文案 */
  label?: string
  /** 整体进度百分比（0 ~ 100，可选） */
  progress?: number
}

/** 3) Skill 技能激活提示事件 */
export interface SseSkillEvent extends SseBaseEvent {
  /** 事件类型标识 */
  type: 'skill'
  /** 激活的 Skill 唯一标识 */
  skillId: string
  /** 展示给用户的 Skill 名称 */
  skillName: string
  /** 触发方式：`auto` 为意图路由自动识别加载，`manual` 为用户手动指定 */
  trigger: 'auto' | 'manual'
}

/** 4) 深度思考过程流式增量事件（用于折叠思考面板，前端建议 60fps rAF 合批） */
export interface SseReasoningDeltaEvent extends SseBaseEvent {
  /** 事件类型标识 */
  type: 'reasoning_delta'
  /** 本次推送新增的思考文本片段 */
  chunk: string
}

/** 5) 深度思考过程结束事件 */
export interface SseReasoningDoneEvent extends SseBaseEvent {
  /** 事件类型标识 */
  type: 'reasoning_done'
  /** 本次思考阶段总耗时（毫秒） */
  durationMs: number
}

/** 6) 正文打字机流式增量事件（仅含过滤后的最终回答输出，前端建议 60fps rAF 合批） */
export interface SseTokenEvent extends SseBaseEvent {
  /** 事件类型标识 */
  type: 'token'
  /** 本次推送新增的正文 Markdown 片段 */
  chunk: string
}

/** 7) 工具开始调用事件（内置知识库检索 / Skill 工具 / 外部 MCP 工具） */
export interface SseToolStartEvent extends SseBaseEvent {
  /** 事件类型标识 */
  type: 'tool_start'
  /** 本次工具调用唯一 ID（用于与后续 `tool_end` 精准配对） */
  toolCallId: string
  /** 工具注册名（如 `knowledge_search`） */
  name: string
  /** 工具来源分类 */
  source: CapabilitySource
  /** 展示给用户的友好标题（如“正在检索知识库...”） */
  label?: string
  /** 脱敏后的入参摘要预览（可选） */
  argsPreview?: string
}

/** 8) 工具调用结束事件 */
export interface SseToolEndEvent extends SseBaseEvent {
  /** 事件类型标识 */
  type: 'tool_end'
  /** 对应的工具调用唯一 ID */
  toolCallId: string
  /** 工具注册名 */
  name: string
  /** 工具执行最终状态：`done` 成功，`error` 失败已兜底 */
  status: 'done' | 'error'
  /** 工具执行耗时（毫秒，可选） */
  durationMs?: number
  /** 执行结果简要摘要（如“命中 5 条相关文档”） */
  summary?: string
  /** Store 大结果卸载取货码：输出过大时前端凭此分页拉取全量结果 */
  artifactKey?: string
}

/** 9) 知识库 RAG 或联网检索引用来源事件 */
export interface SseCitationsEvent extends SseBaseEvent {
  /** 事件类型标识 */
  type: 'citations'
  /** 本轮回答参考的引用来源列表 */
  items: CitationItem[]
}

/** 10) Generative UI 卡片推送事件 */
export interface SseUiBlockEvent extends SseBaseEvent {
  /** 事件类型标识 */
  type: 'ui_block'
  /** 卡片唯一 ID（用于同卡片原地刷新或去重） */
  blockId: string
  /** 渲染策略：`append` 追加新卡片（默认），`replace` 按 `blockId` 原地替换更新 */
  mode?: 'append' | 'replace'
  /** 卡片具体内容载荷 */
  payload: UiBlockPayload
}

/** 11) HITL 人工打断挂起事件（选项确认 / 工具确认 / 动态表单） */
export interface SseInterruptEvent extends SseBaseEvent {
  /** 事件类型标识 */
  type: 'interrupt'
  /** 本次中断的唯一 ID（恢复时作为 `ResumeInterrupt.decisions` 的键） */
  interruptId: string
  /** 渲染中断交互卡片所需的载荷 */
  payload: InterruptPayload
}

/** 12) 本轮流式输出正常结束事件 */
export interface SseDoneEvent extends SseBaseEvent {
  /** 事件类型标识 */
  type: 'done'
  /** 本轮结束原因：`completed` 正常完成，`interrupted` 挂起待人工处理，`aborted` 已中止 */
  finalStatus: 'completed' | 'interrupted' | 'aborted'
  /** 本轮结束时的最新 Checkpoint ID（用于后续 Time Travel 分叉） */
  checkpointId?: string
  /** 本轮 Token 消耗与成本统计（可选） */
  usage?: TokenUsage
}

/** 13) 流式过程异常通知事件（如 409 会话锁冲突、超时、模型报错） */
export interface SseErrorEvent extends SseBaseEvent {
  /** 事件类型标识 */
  type: 'error'
  /** 业务或 HTTP 错误码 */
  code: number
  /** 展示给用户的错误提示信息 */
  message: string
  /** 关联的请求追踪 ID（可选） */
  requestId?: string
  /** 是否建议前端提供“点击重试”按钮 */
  retryable?: boolean
}

/** 后端通过 SSE 推送给前端的事件总联合类型 */
export type SseEvent
  = | SseMetaEvent
    | SseNodeProgressEvent
    | SseSkillEvent
    | SseReasoningDeltaEvent
    | SseReasoningDoneEvent
    | SseTokenEvent
    | SseToolStartEvent
    | SseToolEndEvent
    | SseCitationsEvent
    | SseUiBlockEvent
    | SseInterruptEvent
    | SseDoneEvent
    | SseErrorEvent

/** 所有具名 SSE 事件类型集合（用于运行时快速校验） */
export const SSE_EVENT_TYPES = [
  'meta',
  'node_progress',
  'skill',
  'reasoning_delta',
  'reasoning_done',
  'token',
  'tool_start',
  'tool_end',
  'citations',
  'ui_block',
  'interrupt',
  'done',
  'error',
] as const

export type SseEventType = (typeof SSE_EVENT_TYPES)[number]

const SSE_EVENT_TYPE_SET: ReadonlySet<string> = new Set(SSE_EVENT_TYPES)

/** 运行时类型守卫：校验反序列化后的 JSON 是否为合法 `SseEvent` */
export function isSseEvent(value: unknown): value is SseEvent {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const record = value as Record<string, unknown>
  return (
    typeof record.type === 'string'
    && SSE_EVENT_TYPE_SET.has(record.type)
    && typeof record.id === 'string'
    && typeof record.conversationId === 'string'
  )
}
