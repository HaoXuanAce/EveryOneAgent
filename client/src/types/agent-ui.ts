import type {
  CheckpointItem,
  InterruptPayload,
  InterruptResumeDecision,
} from '@everyone-agent/shared'

export type RiskLevel = 'HIGH' | 'MEDIUM' | 'LOW'

export interface NodeProgressStep {
  node: string
  status: 'running' | 'completed' | 'failed'
  label: string
  progress?: number
}

export interface MarkdownUiBlock {
  id: string
  kind: 'markdown'
  content: string
  streaming: boolean
}

export interface NodeProgressUiBlock {
  id: string
  kind: 'node_progress'
  groupId: string
  activeNode: string
  status: 'running' | 'completed' | 'failed'
  label: string
  progress: number
  completedWorkers?: number
  totalWorkers?: number
  steps: NodeProgressStep[]
}

export interface RiskClauseUiBlock {
  id: string
  kind: 'risk_clause'
  title: string
  riskLevel: RiskLevel
  clauseRef?: string
  excerpt: string
  matchedPolicies: string[]
  suggestion: string
}

export interface DualApprovalUiBlock {
  id: string
  kind: 'dual_approval'
  conversationId: string
  interruptId: string
  payload: InterruptPayload
  submitting: boolean
  resolved: boolean
  resolvedDecision?: InterruptResumeDecision
  errorMessage?: string
}

export interface TimeTravelUiBlock {
  id: string
  kind: 'time_travel'
  conversationId: string
  checkpoints: CheckpointItem[]
  submittingCheckpointId?: string | null
  lastForkedCheckpointId?: string | null
  errorMessage?: string
}

/** 对话流中可混排渲染的异构 UI 部件总联合类型 */
export type UiBlock
  = | MarkdownUiBlock
    | NodeProgressUiBlock
    | RiskClauseUiBlock
    | DualApprovalUiBlock
    | TimeTravelUiBlock

/** 卡片向上层抛出的交互动作（卡片组件内部零网络请求，统一由 useAgentStream 闭环处理） */
export type UiActionEvent
  = | {
    type: 'approval_submit'
    blockId: string
    conversationId: string
    interruptId: string
    decision: InterruptResumeDecision
  }
  | {
    type: 'fork_checkpoint'
    blockId: string
    conversationId: string
    checkpointId: string
    asNode?: string
    patchValues?: Record<string, unknown>
    reason?: string
  }
