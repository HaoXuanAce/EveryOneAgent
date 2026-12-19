/**
 * @fileoverview 前后端共享的底层基础类型（无外部依赖，避免循环引用）
 */

/**
 * 工具与能力来源分类（对应后端 `agent/capabilities/` 下三大目录）
 * - `builtin`：系统内置原生工具（如知识库混合检索 `knowledge_search`）
 * - `skill`：通过 Skill 技能包按需激活的扩展能力
 * - `mcp`：来自外部 MCP Server 的工具
 */
export type CapabilitySource = 'builtin' | 'skill' | 'mcp'

/** 单轮对话的 Token 消耗与费用统计 */
export interface TokenUsage {
  /** 输入提示词消耗的 Token 数 */
  promptTokens: number
  /** 模型生成输出消耗的 Token 数 */
  completionTokens: number
  /** 本轮总消耗 Token 数 */
  totalTokens: number
  /** 按模型单价估算的本轮费用（可选） */
  cost?: number
}
