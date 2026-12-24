import type { ConversationMessage } from '@everyone-agent/shared'
import type { ChatConversation, ChatMessage } from '@/types/chat'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import {
  deleteConversation as deleteConversationApi,
  getConversationList,
  getConversationMessages,
  updateConversation as updateConversationApi,
  updateMessageFeedback as updateMessageFeedbackApi,
} from '@/api/conversation'

/** 生成带时间戳与随机后缀的本地临时 ID */
function createTempId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

/** 将服务端返回的会话消息结构转换为前端消息模型 */
function toClientMessage(msg: ConversationMessage): ChatMessage {
  return {
    id: msg.id,
    role: msg.role,
    content: msg.content,
    reasoning: msg.reasoning,
    reasoningDurationMs: msg.reasoningDurationMs,
    attachments: msg.attachments,
    feedback: msg.feedback ?? null,
    createdAt: msg.createdAt,
  }
}

/** 纯会话与消息数据仓库：仅负责会话列表、当前激活会话与消息 CRUD */
export const useChatStore = defineStore('chat', () => {
  /** 会话列表 */
  const conversations = ref<ChatConversation[]>([])
  /** 当前激活的会话 ID（null 表示处于新对话页） */
  const activeConversationId = ref<string | null>(null)
  /** 会话列表加载状态 */
  const isLoadingConversations = ref<boolean>(false)
  /** 当前会话历史消息加载状态 */
  const isLoadingMessages = ref<boolean>(false)
  /** 已从服务端拉取过历史消息的会话 ID 集合，用于避免切换会话时重复请求 */
  const loadedConversationIds = new Set<string>()

  /** 当前激活的会话对象 */
  const activeConversation = computed<ChatConversation | null>(() => {
    if (!activeConversationId.value) {
      return null
    }
    return conversations.value.find(c => c.id === activeConversationId.value) ?? null
  })

  /** 按置顶优先、更新时间倒序排列的会话列表 */
  const sortedConversations = computed<ChatConversation[]>(() => {
    return [...conversations.value].sort((a, b) => {
      if (a.pinned !== b.pinned) {
        return a.pinned
          ? -1
          : 1
      }
      return b.updatedAt - a.updatedAt
    })
  })

  /** 清空全部会话与消息缓存（退出登录或重置工作区时调用） */
  function resetWorkspace() {
    conversations.value = []
    activeConversationId.value = null
    loadedConversationIds.clear()
  }

  /** 在本地创建临时会话并设为激活，待首包 meta 返回真实 ID 后替换 */
  function createTempConversation(titleSource: string): ChatConversation {
    const now = Date.now()
    const newConv: ChatConversation = {
      id: createTempId('temp_conv'),
      title: titleSource.slice(0, 28) + (titleSource.length > 28
        ? '…'
        : ''),
      pinned: false,
      messages: [],
      createdAt: now,
      updatedAt: now,
    }
    conversations.value.unshift(newConv)
    activeConversationId.value = newConv.id
    return conversations.value[0]!
  }

  /** 用服务端返回的真实会话 ID 替换本地临时 ID */
  function replaceConversationId(oldId: string, newId: string) {
    const target = conversations.value.find(c => c.id === oldId)
    if (target) {
      target.id = newId
    }
    loadedConversationIds.add(newId)
    if (activeConversationId.value === oldId) {
      activeConversationId.value = newId
    }
  }

  /** 拉取最近会话列表，并复用本地已缓存的各会话消息避免刷新丢失 */
  async function fetchConversations(): Promise<void> {
    isLoadingConversations.value = true
    try {
      const list = await getConversationList({ limit: 50 })

      // 保留内存中已加载的消息列表，避免刷新会话列表时清空已读内容
      const existingMap = new Map(
        conversations.value.map(c => [c.id, c.messages]),
      )

      conversations.value = list.map(item => ({
        id: item.id,
        title: item.title,
        pinned: item.pinned,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        messages: existingMap.get(item.id) ?? [],
      }))
    }
    finally {
      isLoadingConversations.value = false
    }
  }

  /** 拉取指定会话的历史消息（尚未落库的临时会话直接跳过） */
  async function fetchMessages(conversationId: string): Promise<void> {
    if (conversationId.startsWith('temp_')) {
      return
    }
    isLoadingMessages.value = true
    try {
      const rows = await getConversationMessages(conversationId)
      const target = conversations.value.find(c => c.id === conversationId)
      if (target) {
        target.messages = rows.map(toClientMessage)
        loadedConversationIds.add(conversationId)
      }
    }
    finally {
      isLoadingMessages.value = false
    }
  }

  /** 开始新对话（清空激活会话 ID，返回空白输入视图） */
  function startNewChat() {
    activeConversationId.value = null
  }

  /** 切换到指定会话；若本地尚未加载其历史消息则按需拉取 */
  async function selectConversation(id: string) {
    const target = conversations.value.find(c => c.id === id)
    if (!target) {
      return
    }
    activeConversationId.value = target.id

    if (!loadedConversationIds.has(id) && target.messages.length === 0) {
      await fetchMessages(id)
    }
  }

  /** 删除指定会话（先乐观更新本地状态，已落库会话再异步通知服务端删除） */
  async function deleteConversation(id: string) {
    conversations.value = conversations.value.filter(c => c.id !== id)
    loadedConversationIds.delete(id)
    if (activeConversationId.value === id) {
      activeConversationId.value = null
    }

    if (!id.startsWith('temp_')) {
      await deleteConversationApi(id).catch(() => undefined)
    }
  }

  /** 重命名指定会话（忽略纯空白标题，已落库会话同步更新至服务端） */
  async function renameConversation(id: string, title: string) {
    const trimmed = title.trim()
    if (!trimmed) {
      return
    }
    const target = conversations.value.find(c => c.id === id)
    if (target) {
      target.title = trimmed
    }
    if (!id.startsWith('temp_')) {
      await updateConversationApi(id, { title: trimmed }).catch(() => undefined)
    }
  }

  /** 切换指定会话的置顶状态，已落库会话同步持久化到服务端 */
  async function togglePinConversation(id: string) {
    const target = conversations.value.find(c => c.id === id)
    if (!target) {
      return
    }
    target.pinned = !target.pinned
    if (!id.startsWith('temp_')) {
      await updateConversationApi(id, { pinned: target.pinned }).catch(() => undefined)
    }
  }

  /** 设置或取消当前会话指定消息的点赞/点踩反馈（再次点击同一项取消） */
  async function setMessageFeedback(messageId: string, feedback: 'up' | 'down') {
    const conv = activeConversation.value
    if (!conv) {
      return
    }
    const msg = conv.messages.find(m => m.id === messageId)
    if (!msg) {
      return
    }
    msg.feedback = msg.feedback === feedback
      ? null
      : feedback

    // 仅对已落库的会话和消息同步反馈到服务端
    if (!conv.id.startsWith('temp_') && !messageId.startsWith('local_')) {
      await updateMessageFeedbackApi(conv.id, messageId, {
        feedback: msg.feedback,
      }).catch(() => undefined)
    }
  }

  return {
    conversations,
    activeConversationId,
    activeConversation,
    sortedConversations,
    isLoadingConversations,
    isLoadingMessages,
    resetWorkspace,
    createTempConversation,
    replaceConversationId,
    fetchConversations,
    fetchMessages,
    startNewChat,
    selectConversation,
    deleteConversation,
    renameConversation,
    togglePinConversation,
    setMessageFeedback,
  }
})
