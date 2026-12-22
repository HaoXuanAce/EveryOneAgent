import type { ActiveChatRun, StopChatRunResult } from './interface/chat'
import request from '@/utils/request'

/** 查询指定会话是否存在运行中的后台生成任务 */
export function getActiveChatRun(conversationId: string) {
  return request.get<ActiveChatRun | null>(
    `/chat/conversations/${encodeURIComponent(conversationId)}/active-run`,
  )
}

/** 显式停止服务端正在运行的后台生成任务 */
export function stopChatRun(runId: string) {
  return request.post<StopChatRunResult>(
    `/chat/runs/${encodeURIComponent(runId)}/stop`,
  )
}
