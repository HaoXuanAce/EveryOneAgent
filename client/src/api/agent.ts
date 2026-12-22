import type { ForkCheckpoint, ResumeInterrupt } from './interface/agent'
import request from '@/utils/request'

export function resumeInterruptApi(data: ResumeInterrupt, endpoint = '/approvals/resume') {
  return request.post<unknown>(endpoint, data)
}

export function forkCheckpointApi(data: ForkCheckpoint, endpoint?: string) {
  const url = endpoint ?? `/conversations/${encodeURIComponent(data.conversationId)}/fork`
  return request.post<unknown>(url, data)
}
