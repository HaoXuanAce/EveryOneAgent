<script setup lang="ts">
import type { ChatAttachment } from '@/types/chat'
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ChatComposer from '@/components/chat/ChatComposer.vue'
import ChatHeader from '@/components/chat/ChatHeader.vue'
import ChatMessageList from '@/components/chat/ChatMessageList.vue'
import ChatSearchDialog from '@/components/chat/ChatSearchDialog.vue'
import ChatSidebar from '@/components/chat/ChatSidebar.vue'
import ChatWelcome from '@/components/chat/ChatWelcome.vue'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useAuthStore } from '@/stores/auth'
import { useChatStore } from '@/stores/chat'

const authStore = useAuthStore()
const chatStore = useChatStore()
const route = useRoute()
const router = useRouter()

const searchOpen = ref(false)

function handleSend(content: string, attachments: ChatAttachment[]) {
  chatStore.sendMessage(content, attachments)
}

function handleGlobalKeydown(e: KeyboardEvent) {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    searchOpen.value = !searchOpen.value
  }
}

// Sync route -> store
watch(
  () => route.params.id,
  (id) => {
    if (typeof id === 'string' && id) {
      if (chatStore.activeConversationId !== id) {
        const exists = chatStore.conversations.some(c => c.id === id)
        if (exists) {
          void chatStore.selectConversation(id)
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
  chatStore.applyTheme(chatStore.theme)
  if (window.innerWidth < 768) {
    chatStore.setSidebarOpen(false)
  }
  window.addEventListener('keydown', handleGlobalKeydown)

  if (authStore.isAuthenticated) {
    await Promise.all([
      authStore.fetchMe(),
      chatStore.fetchConversations().catch(() => undefined),
    ])

    const routeId = route.params.id
    if (typeof routeId === 'string' && routeId) {
      const exists = chatStore.conversations.some(c => c.id === routeId)
      if (exists) {
        await chatStore.selectConversation(routeId)
      }
      else {
        router.replace('/')
      }
    }
  }
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleGlobalKeydown)
})
</script>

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
            :is-streaming="chatStore.isStreaming"
          />

          <div class="shrink-0 bg-background px-4 pt-1 pb-3">
            <ChatComposer @send="handleSend" />
            <p class="mt-2 text-center text-[11.5px] text-muted-foreground">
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
