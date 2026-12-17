import type {
  ConversationMessage,
  ConversationSummary,
} from '@everyone-agent/shared'
import type {
  ChatAttachment,
  ChatConversation,
  ChatMessage,
  ModelOption,
  ThemeMode,
} from '@/types/chat'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { apiJson } from '@/core/http/auth-fetch'
import { streamChatCompletion } from '@/services/chatStream'

export const AVAILABLE_MODELS: ModelOption[] = [
  {
    id: 'gpt-4o',
    name: 'GPT-4o',
    description: '适合绝大多数日常问答、写作与多模态任务',
  },
  {
    id: 'gpt-4.1',
    name: 'GPT-4.1',
    badge: 'New',
    description: '更强的长上下文指令遵循与工程代码能力',
  },
  {
    id: 'o3-mini',
    name: 'o3-mini',
    badge: '推理',
    description: '展示完整思考链，擅长复杂架构设计与逻辑推理',
    supportsReasoning: true,
  },
  {
    id: 'gpt-4o-mini',
    name: 'GPT-4o mini',
    badge: '轻量',
    description: '响应极快、成本更低，适合轻量高频交互',
  },
]

function uid(prefix: string): string {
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
    modelId: msg.modelId,
    feedback: msg.feedback ?? null,
    createdAt: msg.createdAt,
  }
}

export const useChatStore = defineStore(
  'chat',
  () => {
    const conversations = ref<ChatConversation[]>([])
    const activeConversationId = ref<string | null>(null)
    const selectedModelId = ref<string>('gpt-4o')
    const webSearchEnabled = ref<boolean>(false)
    const deepThinkEnabled = ref<boolean>(false)
    const sidebarOpen = ref<boolean>(true)
    const theme = ref<ThemeMode>('light')

    // Transient runtime states (not persisted)
    const isStreaming = ref<boolean>(false)
    const isLoadingConversations = ref<boolean>(false)
    const isLoadingMessages = ref<boolean>(false)
    const streamingConversationId = ref<string | null>(null)
    const loadedConversationIds = new Set<string>()
    let activeAbortController: AbortController | null = null

    const activeConversation = computed<ChatConversation | null>(() => {
      if (!activeConversationId.value)
        return null
      return (
        conversations.value.find(c => c.id === activeConversationId.value)
        ?? null
      )
    })

    const currentModel = computed<ModelOption>(() => {
      const modelId = activeConversation.value?.modelId || selectedModelId.value
      return (
        AVAILABLE_MODELS.find(m => m.id === modelId) ?? AVAILABLE_MODELS[0]!
      )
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

    function applyTheme(mode: ThemeMode) {
      theme.value = mode
      if (typeof document !== 'undefined') {
        document.documentElement.classList.toggle('dark', mode === 'dark')
      }
    }

    function toggleTheme() {
      applyTheme(theme.value === 'dark'
        ? 'light'
        : 'dark')
    }

    function toggleSidebar() {
      sidebarOpen.value = !sidebarOpen.value
    }

    function setSidebarOpen(open: boolean) {
      sidebarOpen.value = open
    }

    function setModel(modelId: string) {
      selectedModelId.value = modelId
      if (activeConversation.value) {
        activeConversation.value.modelId = modelId
      }
    }

    function resetWorkspace() {
      stopGeneration()
      conversations.value = []
      activeConversationId.value = null
      loadedConversationIds.clear()
    }

    async function fetchConversations(): Promise<void> {
      isLoadingConversations.value = true
      try {
        const list = await apiJson<ConversationSummary[]>(
          '/api/conversations?limit=50',
        )

        const existingMap = new Map(
          conversations.value.map(c => [c.id, c.messages]),
        )

        conversations.value = list.map(item => ({
          id: item.id,
          title: item.title,
          modelId: item.modelId,
          pinned: item.pinned,
          createdAt: item.createdAt,
          updatedAt: item.updatedAt,
          messages: existingMap.get(item.id) ?? [],
        }))

        if (
          activeConversationId.value
          && !conversations.value.some(c => c.id === activeConversationId.value)
        ) {
          activeConversationId.value = null
        }
      }
      finally {
        isLoadingConversations.value = false
      }
    }

    async function fetchMessages(conversationId: string): Promise<void> {
      if (conversationId.startsWith('temp_'))
        return
      isLoadingMessages.value = true
      try {
        const rows = await apiJson<ConversationMessage[]>(
          `/api/conversations/${encodeURIComponent(conversationId)}/messages`,
        )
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
      if (isStreaming.value) {
        stopGeneration()
      }
      activeConversationId.value = null
    }

    async function selectConversation(id: string) {
      if (isStreaming.value && streamingConversationId.value !== id) {
        stopGeneration()
      }
      const target = conversations.value.find(c => c.id === id)
      if (!target)
        return
      activeConversationId.value = target.id
      selectedModelId.value = target.modelId

      if (!loadedConversationIds.has(id) && target.messages.length === 0) {
        await fetchMessages(id)
      }
    }

    async function deleteConversation(id: string) {
      if (streamingConversationId.value === id) {
        stopGeneration()
      }
      conversations.value = conversations.value.filter(c => c.id !== id)
      loadedConversationIds.delete(id)
      if (activeConversationId.value === id) {
        activeConversationId.value = null
      }

      if (!id.startsWith('temp_')) {
        await apiJson(`/api/conversations/${encodeURIComponent(id)}`, {
          method: 'DELETE',
        }).catch(() => undefined)
      }
    }

    async function renameConversation(id: string, title: string) {
      const trimmed = title.trim()
      if (!trimmed)
        return
      const target = conversations.value.find(c => c.id === id)
      if (target) {
        target.title = trimmed
      }
      if (!id.startsWith('temp_')) {
        await apiJson(`/api/conversations/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          body: JSON.stringify({ title: trimmed }),
        }).catch(() => undefined)
      }
    }

    async function togglePinConversation(id: string) {
      const target = conversations.value.find(c => c.id === id)
      if (!target)
        return
      target.pinned = !target.pinned
      if (!id.startsWith('temp_')) {
        await apiJson(`/api/conversations/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          body: JSON.stringify({ pinned: target.pinned }),
        }).catch(() => undefined)
      }
    }

    async function setMessageFeedback(messageId: string, feedback: 'up' | 'down') {
      const conv = activeConversation.value
      if (!conv)
        return
      const msg = conv.messages.find(m => m.id === messageId)
      if (!msg)
        return
      msg.feedback = msg.feedback === feedback
        ? null
        : feedback

      if (!conv.id.startsWith('temp_') && !messageId.startsWith('local_')) {
        await apiJson(
          `/api/conversations/${encodeURIComponent(conv.id)}/messages/${encodeURIComponent(messageId)}/feedback`,
          {
            method: 'PATCH',
            body: JSON.stringify({ feedback: msg.feedback }),
          },
        ).catch(() => undefined)
      }
    }

    function stopGeneration() {
      if (activeAbortController) {
        activeAbortController.abort()
        activeAbortController = null
      }
      if (streamingConversationId.value) {
        const conv = conversations.value.find(
          c => c.id === streamingConversationId.value,
        )
        const lastMsg = conv?.messages[conv.messages.length - 1]
        if (lastMsg && lastMsg.role === 'assistant') {
          lastMsg.isStreaming = false
          if (lastMsg.toolCalls) {
            lastMsg.toolCalls.forEach((t) => {
              if (t.status === 'running')
                t.status = 'done'
            })
          }
        }
      }
      isStreaming.value = false
      streamingConversationId.value = null
    }

    async function runAssistantStream(
      conversation: ChatConversation,
      prompt: string,
      attachments: ChatAttachment[] = [],
      isNewConversation = false,
    ) {
      const assistantMessage: ChatMessage = {
        id: uid('local_msg'),
        role: 'assistant',
        content: '',
        reasoning: '',
        toolCalls: [],
        modelId: conversation.modelId,
        feedback: null,
        createdAt: Date.now(),
        isStreaming: true,
      }

      conversation.messages.push(assistantMessage)
      conversation.updatedAt = Date.now()

      const controller = new AbortController()
      activeAbortController = controller
      isStreaming.value = true
      streamingConversationId.value = conversation.id

      const targetMsg = conversation.messages[conversation.messages.length - 1]!

      try {
        await streamChatCompletion({
          threadId: isNewConversation || conversation.id.startsWith('temp_')
            ? undefined
            : conversation.id,
          prompt,
          modelId: conversation.modelId,
          webSearch: webSearchEnabled.value,
          deepThink: deepThinkEnabled.value,
          attachments,
          signal: controller.signal,
          onEvent(event) {
            if (event.type === 'meta') {
              if (conversation.id !== event.threadId) {
                const oldId = conversation.id
                conversation.id = event.threadId
                loadedConversationIds.add(event.threadId)
                if (activeConversationId.value === oldId) {
                  activeConversationId.value = event.threadId
                }
                if (streamingConversationId.value === oldId) {
                  streamingConversationId.value = event.threadId
                }
              }
            }
            else if (event.type === 'reasoning_delta') {
              targetMsg.reasoning = (targetMsg.reasoning || '') + event.content
            }
            else if (event.type === 'reasoning_done') {
              targetMsg.reasoningDurationMs = event.durationMs
            }
            else if (event.type === 'tool_start') {
              targetMsg.toolCalls = targetMsg.toolCalls || []
              targetMsg.toolCalls.push({
                id: event.id,
                name: event.name,
                status: 'running',
                summary: event.summary,
              })
            }
            else if (event.type === 'tool_end') {
              const call = targetMsg.toolCalls?.find(t => t.id === event.id)
              if (call) {
                call.status = event.status ?? 'done'
                if (event.summary)
                  call.summary = event.summary
              }
            }
            else if (event.type === 'delta') {
              targetMsg.content += event.content
            }
            else if (event.type === 'error') {
              targetMsg.content
                = targetMsg.content || `**请求错误**：${event.message}`
              targetMsg.isStreaming = false
            }
            else if (event.type === 'done') {
              targetMsg.isStreaming = false
            }
          },
        })
      }
      catch (err) {
        if (!(err instanceof DOMException && err.name === 'AbortError')) {
          const reason
            = err instanceof Error
              ? err.message
              : '生成回复时发生错误，请稍后重试。'
          targetMsg.content = targetMsg.content || `**请求失败**：${reason}`
        }
      }
      finally {
        targetMsg.isStreaming = false
        conversation.updatedAt = Date.now()
        if (activeAbortController === controller) {
          activeAbortController = null
          isStreaming.value = false
          streamingConversationId.value = null
        }
      }
    }

    async function sendMessage(
      rawContent: string,
      attachments: ChatAttachment[] = [],
    ) {
      const content = rawContent.trim()
      if ((!content && attachments.length === 0) || isStreaming.value)
        return

      let isNewConversation = false
      let conversation = activeConversation.value
      if (!conversation) {
        isNewConversation = true
        const now = Date.now()
        const titleSource = content || attachments[0]?.name || '新对话'
        const newConv: ChatConversation = {
          id: uid('temp_conv'),
          title:
            titleSource.slice(0, 28) + (titleSource.length > 28
              ? '…'
              : ''),
          modelId: selectedModelId.value,
          pinned: false,
          messages: [],
          createdAt: now,
          updatedAt: now,
        }
        conversations.value.unshift(newConv)
        activeConversationId.value = newConv.id
        conversation = conversations.value[0]!
      }

      const userMessage: ChatMessage = {
        id: uid('local_msg'),
        role: 'user',
        content,
        attachments: attachments.length > 0
          ? attachments
          : undefined,
        createdAt: Date.now(),
      }

      conversation.messages.push(userMessage)
      conversation.updatedAt = Date.now()

      await runAssistantStream(
        conversation,
        content || `分析附件：${attachments.map(a => a.name).join(', ')}`,
        attachments,
        isNewConversation,
      )
    }

    async function regenerateMessage(assistantMessageId: string) {
      if (isStreaming.value)
        return
      const conv = activeConversation.value
      if (!conv)
        return

      const idx = conv.messages.findIndex(m => m.id === assistantMessageId)
      if (idx === -1)
        return

      let userPrompt = ''
      for (let i = idx - 1; i >= 0; i--) {
        if (conv.messages[i]?.role === 'user') {
          userPrompt = conv.messages[i]!.content
          break
        }
      }
      if (!userPrompt)
        return

      conv.messages.splice(idx)
      await runAssistantStream(conv, userPrompt)
    }

    async function editUserMessageAndResend(
      messageId: string,
      newContent: string,
    ) {
      const trimmed = newContent.trim()
      if (!trimmed || isStreaming.value)
        return
      const conv = activeConversation.value
      if (!conv)
        return

      const idx = conv.messages.findIndex(m => m.id === messageId)
      if (idx === -1)
        return

      const target = conv.messages[idx]!
      target.content = trimmed
      conv.messages.splice(idx + 1)

      await runAssistantStream(conv, trimmed)
    }

    return {
      conversations,
      activeConversationId,
      activeConversation,
      sortedConversations,
      selectedModelId,
      currentModel,
      webSearchEnabled,
      deepThinkEnabled,
      sidebarOpen,
      theme,
      isStreaming,
      isLoadingConversations,
      isLoadingMessages,
      applyTheme,
      toggleTheme,
      toggleSidebar,
      setSidebarOpen,
      setModel,
      resetWorkspace,
      fetchConversations,
      fetchMessages,
      startNewChat,
      selectConversation,
      deleteConversation,
      renameConversation,
      togglePinConversation,
      setMessageFeedback,
      sendMessage,
      stopGeneration,
      regenerateMessage,
      editUserMessageAndResend,
    }
  },
  {
    persist: {
      key: 'everyone-agent-chat',
      pick: [
        'selectedModelId',
        'webSearchEnabled',
        'deepThinkEnabled',
        'sidebarOpen',
        'theme',
      ],
    },
  },
)
