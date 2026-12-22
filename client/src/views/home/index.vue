<template>
  <TooltipProvider :delay-duration="250">
    <div class="flex h-screen w-screen overflow-hidden bg-background text-foreground">
      <!-- Left Collapsible Sidebar -->
      <ChatSidebar @open-search="searchOpen = true" />

      <!-- Main Chat Canvas -->
      <div class="flex min-w-0 flex-1 flex-col bg-background">
        <ChatHeader />

        <!-- Active Conversation View -->
        <template v-if="chatStore.activeConversation">
          <ChatMessageList
            :messages="chatStore.activeConversation.messages"
            :is-streaming="isStreaming"
          />

          <div class="shrink-0 bg-background px-4 pt-1 pb-3">
            <!-- 断线指数退避重连状态提示 -->
            <div
              v-if="activeReconnectState"
              class="mx-auto mb-2 flex w-full max-w-3xl items-center justify-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-700 dark:text-amber-400"
            >
              <LoaderCircleIcon class="size-3.5 animate-spin" />
              <span>
                网络波动，正在重连 {{ activeReconnectState.attempt }}/{{ activeReconnectState.maxAttempts }}…
              </span>
            </div>

            <ChatComposer @send="handleSend" />
            <p class="mt-2 text-center text-xs text-muted-foreground">
              EveryOneAgent 可能会犯错，请核查重要信息。
            </p>
          </div>
        </template>

        <!-- New Chat Centered Welcome Screen -->
        <ChatWelcome v-else @send="handleSend" />
      </div>

      <!-- Search Dialog (Cmd/Ctrl + K) -->
      <ChatSearchDialog v-model:open="searchOpen" />
    </div>
  </TooltipProvider>
</template>

<script setup lang="ts">
import type { ChatAttachment } from '@/types/chat'
import { LoaderCircleIcon } from '@lucide/vue'
import { breakpointsTailwind, useBreakpoints, useEventListener } from '@vueuse/core'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useChatStream } from '@/hooks/useChatStream'
import { useAuthStore } from '@/stores/auth'
import { useChatStore } from '@/stores/chat'
import { useUiStore } from '@/stores/ui'
import ChatComposer from './components/ChatComposer.vue'
import ChatHeader from './components/ChatHeader.vue'
import ChatMessageList from './components/ChatMessageList.vue'
import ChatSearchDialog from './components/ChatSearchDialog.vue'
import ChatSidebar from './components/ChatSidebar.vue'
import ChatWelcome from './components/ChatWelcome.vue'

const authStore = useAuthStore()
const chatStore = useChatStore()
const uiStore = useUiStore()
const {
  isStreaming,
  activeReconnectState,
  sendMessage,
  selectAndResumeConversation,
  detachAllStreams,
} = useChatStream()
const route = useRoute()
const router = useRouter()

const searchOpen = ref(false)
const isMobile = useBreakpoints(breakpointsTailwind).smaller('md')

function handleSend(content: string, attachments: ChatAttachment[]) {
  sendMessage(content, attachments)
}

// 绑定全局 Cmd/Ctrl + K 搜索快捷键，组件卸载时自动清理
useEventListener(window, 'keydown', (e: KeyboardEvent) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    searchOpen.value = !searchOpen.value
  }
})

// Sync route -> store
watch(
  () => route.params.id,
  (id) => {
    if (typeof id === 'string' && id) {
      if (chatStore.activeConversationId !== id) {
        const exists = chatStore.conversations.some(c => c.id === id)
        if (exists) {
          void selectAndResumeConversation(id)
        }
      }
    }
    else if (route.name === 'home' && chatStore.activeConversationId !== null) {
      chatStore.startNewChat()
    }
  },
  { immediate: true },
)

// Sync store -> route
watch(
  () => chatStore.activeConversationId,
  (id) => {
    if (id && !id.startsWith('temp_') && route.params.id !== id) {
      router.push(`/c/${id}`)
    }
    else if (!id && route.name !== 'home') {
      router.push('/')
    }
  },
)

onMounted(async () => {
  if (isMobile.value) {
    uiStore.setSidebarOpen(false)
  }

  if (authStore.isAuthenticated) {
    await Promise.all([
      authStore.fetchMe(),
      chatStore.fetchConversations().catch(() => undefined),
    ])

    const routeId = route.params.id
    if (typeof routeId === 'string' && routeId) {
      const exists = chatStore.conversations.some(c => c.id === routeId)
      if (exists) {
        await selectAndResumeConversation(routeId)
      }
      else {
        router.replace('/')
      }
    }
  }
})

onBeforeUnmount(() => {
  // 页面卸载仅断开前端订阅，不中止服务端后台生成任务
  detachAllStreams()
})
</script>
