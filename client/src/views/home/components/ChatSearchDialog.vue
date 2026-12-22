<template>
  <Dialog v-model:open="open">
    <DialogContent
      class="gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-lg"
      :show-close-button="false"
    >
      <DialogHeader class="sr-only">
        <DialogTitle>搜索聊天</DialogTitle>
        <DialogDescription>按标题或消息内容搜索历史对话</DialogDescription>
      </DialogHeader>

      <!-- Search Input Bar -->
      <div class="flex items-center gap-2.5 border-b border-border px-4 py-3.5">
        <SearchIcon class="size-4 shrink-0 text-muted-foreground" />
        <input
          v-model="query"
          type="text"
          autofocus
          placeholder="搜索聊天记录…"
          class="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
        >
      </div>

      <!-- Result List -->
      <div class="max-h-96 overflow-y-auto p-2">
        <button
          type="button"
          class="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-foreground transition-colors hover:bg-accent"
          @click="handleNewChat"
        >
          <SquarePenIcon class="size-4 text-muted-foreground" />
          <span>开启新聊天</span>
        </button>

        <div v-if="filtered.length === 0" class="py-10 text-center text-sm text-muted-foreground">
          没有找到匹配的对话
        </div>

        <div v-else class="mt-1 flex flex-col gap-0.5">
          <div class="px-3 py-1.5 text-xs font-medium text-muted-foreground">
            历史对话
          </div>
          <button
            v-for="conv in filtered"
            :key="conv.id"
            type="button"
            class="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm transition-colors hover:bg-accent"
            @click="handleSelect(conv.id)"
          >
            <MessageSquareIcon class="size-4 shrink-0 text-muted-foreground" />
            <div class="min-w-0 flex-1">
              <div class="truncate text-foreground">
                {{ conv.title }}
              </div>
              <div
                v-if="conv.messages.length > 0"
                class="truncate text-xs text-muted-foreground"
              >
                {{ conv.messages[conv.messages.length - 1]?.content }}
              </div>
            </div>
          </button>
        </div>
      </div>
    </DialogContent>
  </Dialog>
</template>

<script setup lang="ts">
import { MessageSquareIcon, SearchIcon, SquarePenIcon } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useChatStream } from '@/hooks/useChatStream'
import { useChatStore } from '@/stores/chat'

const open = defineModel<boolean>('open', { default: false })
const chatStore = useChatStore()
const { selectAndResumeConversation } = useChatStream()
const query = ref('')

watch(open, (val) => {
  if (val) {
    query.value = ''
  }
})

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) {
    return chatStore.sortedConversations
  }
  return chatStore.sortedConversations.filter((conv) => {
    if (conv.title.toLowerCase().includes(q)) {
      return true
    }
    return conv.messages.some(m => m.content.toLowerCase().includes(q))
  })
})

function handleSelect(id: string) {
  void selectAndResumeConversation(id)
  open.value = false
}

function handleNewChat() {
  chatStore.startNewChat()
  open.value = false
}
</script>
