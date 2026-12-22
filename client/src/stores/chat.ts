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

function createTempId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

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
  const conversations = ref<ChatConversation[]>([])
  const activeConversationId = ref<string | null>(null)
  const isLoadingConversations = ref<boolean>(false)
  const isLoadingMessages = ref<boolean>(false)
  const loadedConversationIds = new Set<string>()

  const activeConversation = computed<ChatConversation | null>(() => {
    if (!activeConversationId.value) {
      return null
    }
    return conversations.value.find(c => c.id === activeConversationId.value) ?? null
  })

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

  async function fetchConversations(): Promise<void> {
    isLoadingConversations.value = true
    try {
      const list = await getConversationList({ limit: 50 })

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

  function startNewChat() {
    activeConversationId.value = null
  }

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
