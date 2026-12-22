import type { Component } from 'vue'
import type { UiBlock } from '@/types/agent-ui'
import StreamMarkdown from '@/components/StreamMarkdown/StreamMarkdown.vue'
import DualApprovalForm from './DualApprovalForm.vue'
import NodeProgressBar from './NodeProgressBar.vue'
import RiskClauseCard from './RiskClauseCard.vue'
import TimeTravelTimeline from './TimeTravelTimeline.vue'

/**
 * 协议驱动的 Generative UI 动态组件注册表：
 * 后续新增业务卡片只需在此注册一行即可零耦合接入对话流。
 */
export const COMPONENT_MAP: Record<UiBlock['kind'], Component> = {
  markdown: StreamMarkdown,
  node_progress: NodeProgressBar,
  risk_clause: RiskClauseCard,
  dual_approval: DualApprovalForm,
  time_travel: TimeTravelTimeline,
}

export function resolveUiComponent(kind: UiBlock['kind']): Component {
  return COMPONENT_MAP[kind]
}

export function resolveUiProps(block: UiBlock): Record<string, unknown> {
  switch (block.kind) {
    case 'markdown':
      return {
        content: block.content,
        streaming: block.streaming,
      }

    case 'node_progress':
      return {
        activeNode: block.activeNode,
        status: block.status,
        label: block.label,
        progress: block.progress,
        completedWorkers: block.completedWorkers,
        totalWorkers: block.totalWorkers,
        steps: block.steps,
      }

    case 'risk_clause':
      return {
        title: block.title,
        riskLevel: block.riskLevel,
        clauseRef: block.clauseRef,
        excerpt: block.excerpt,
        matchedPolicies: block.matchedPolicies,
        suggestion: block.suggestion,
      }

    case 'dual_approval':
      return {
        blockId: block.id,
        conversationId: block.conversationId,
        interruptId: block.interruptId,
        payload: block.payload,
        submitting: block.submitting,
        resolved: block.resolved,
        resolvedDecision: block.resolvedDecision,
        errorMessage: block.errorMessage,
      }

    case 'time_travel':
      return {
        blockId: block.id,
        conversationId: block.conversationId,
        checkpoints: block.checkpoints,
        submittingCheckpointId: block.submittingCheckpointId,
        lastForkedCheckpointId: block.lastForkedCheckpointId,
        errorMessage: block.errorMessage,
      }
  }
}
