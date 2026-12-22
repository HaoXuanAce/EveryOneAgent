/**
 * @fileoverview 前后端共享的 HITL 人工打断、恢复决策与 Time Travel 分叉协议
 */

import type { CapabilitySource } from './common.types.js'

/** 选项交互中的单个候选项 */
export interface ChoiceOption {
  /** 提交给后端的选项值 */
  value: string
  /** 展示给用户的选项名称 */
  label: string
  /** 选项详细说明（可选） */
  description?: string
}

/** 选项交互载荷（用于意图低置信度追问、多方案让用户选择） */
export interface ChoiceInterruptPayload {
  /** 中断交互类型：选项选择 */
  kind: 'choice'
  /** 提示卡片标题 */
  title: string
  /** 补充说明文案（可选） */
  description?: string
  /** 选择模式：`single` 单选，`multiple` 多选 */
  selectionMode: 'single' | 'multiple'
  /** 是否允许用户在预设选项之外输入自定义补充内容 */
  allowCustomInput?: boolean
  /** 可供用户勾选的选项列表 */
  options: ChoiceOption[]
}

/** 高危工具调用三态确认载荷（支持原样批准、修改参数后执行、驳回） */
export interface ToolApprovalInterruptPayload {
  /** 中断交互类型：工具调用确认 */
  kind: 'tool_approval'
  /** 确认卡片标题 */
  title: string
  /** 说明本次工具调用目的与影响范围（可选） */
  description?: string
  /** 即将执行的工具名称 */
  toolName: string
  /** 工具来源（内置工具 / Skill 工具 / 外部 MCP 工具） */
  source: CapabilitySource
  /** 模型计划传入的参数对象（用户选择 `edit` 时可修改后再提交） */
  args: Record<string, unknown>
  /** 操作风险等级提示（可选） */
  riskLevel?: 'LOW' | 'MEDIUM' | 'HIGH'
}

/** 动态表单下拉候选项 */
export interface FormFieldOption {
  /** 选项显示文本 */
  label: string
  /** 选项提交值 */
  value: string | number
}

/** 动态交互表单中的单个字段描述 */
export interface FormFieldSchema {
  /** 字段提交键名 */
  name: string
  /** 表单项显示标签 */
  label: string
  /** 控件类型 */
  type: 'text' | 'textarea' | 'number' | 'select' | 'boolean'
  /** 是否必填 */
  required?: boolean
  /** 表单项初始默认值（可选） */
  defaultValue?: unknown
  /** 下拉选择控件的候选项列表（`type === 'select'` 时使用） */
  options?: FormFieldOption[]
}

/** 动态表单交互载荷（用于补充缺失参数、执行前二次确认） */
export interface FormInterruptPayload {
  /** 中断交互类型：动态表单 */
  kind: 'form'
  /** 表单卡片标题 */
  title: string
  /** 表单用途说明（可选） */
  description?: string
  /** 需要用户填写或确认的字段配置列表 */
  fields: FormFieldSchema[]
  /** 卡片底部允许展示的操作按钮集合 */
  actions: Array<'approve' | 'edit' | 'reject'>
}

/** 所有 HITL 人工打断载荷总联合类型 */
export type InterruptPayload
  = | ChoiceInterruptPayload
    | ToolApprovalInterruptPayload
    | FormInterruptPayload

/** 选项卡片提交决策 */
export interface SelectResumeDecision {
  /** 决策动作：提交选项 */
  action: 'select'
  /** 用户选中的选项 `value` 列表 */
  values: string[]
  /** 用户手动填写的补充说明（`allowCustomInput` 为 true 时可用） */
  customInput?: string
}

/** 原样批准决策 */
export interface ApproveResumeDecision {
  /** 决策动作：原样批准 */
  action: 'approve'
  /** 备注说明（可选） */
  comment?: string
}

/** 修改参数或表单后批准决策 */
export interface EditResumeDecision {
  /** 决策动作：修改后批准 */
  action: 'edit'
  /** 修改后的工具参数或表单字段键值对 */
  editedData: Record<string, unknown>
  /** 修改说明备注（可选） */
  comment?: string
}

/** 拒绝 / 驳回决策 */
export interface RejectResumeDecision {
  /** 决策动作：拒绝 / 驳回 */
  action: 'reject'
  /** 驳回原因（会作为反馈传回 Agent 重新规划） */
  reason: string
}

/** 针对单条中断的用户恢复决策总联合类型 */
export type InterruptResumeDecision
  = | SelectResumeDecision
    | ApproveResumeDecision
    | EditResumeDecision
    | RejectResumeDecision

/**
 * 恢复中断请求体（同时兼容单中断与 LangGraph v1.8 并行多中断恢复）
 * 后端收到后可直接映射为 `new Command({ resume: decisions })`
 */
export interface ResumeInterrupt {
  /** 需要恢复的会话 ID */
  conversationId: string
  /** 中断 ID 到用户决策的映射表：`{ [interruptId]: decision }` */
  decisions: Record<string, InterruptResumeDecision>
}

/** Time Travel 时空分叉请求体（从指定历史节点修改状态并重新执行） */
export interface ForkCheckpoint {
  /** 目标会话 ID */
  conversationId: string
  /** 作为分叉起点的历史 Checkpoint ID */
  checkpointId: string
  /** 指定以哪个节点的身份写入状态补丁（对应 `updateState` 的 `asNode`，可选） */
  asNode?: string
  /** 注入的新状态字段补丁（可选） */
  patchValues?: Record<string, unknown>
  /** 本次分叉重算的备注说明（可选） */
  reason?: string
}
