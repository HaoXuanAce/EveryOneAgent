<template>
  <div class="relative flex-1 overflow-hidden">
    <div
      ref="containerRef"
      class="h-full overflow-y-auto px-4 pt-4 pb-8"
      @scroll="handleScroll"
    >
      <div class="mx-auto flex w-full max-w-[48rem] flex-col">
        <ChatMessageItem
          v-for="(msg, index) in messages"
          :key="msg.id"
          :message="msg"
          :is-last="index === messages.length - 1"
        />
      </div>
    </div>

    <!-- Floating Scroll-to-Bottom Button -->
    <Transition
      enter-active-class="transition-all duration-150"
      enter-from-class="translate-y-2 opacity-0"
      leave-active-class="transition-all duration-150"
      leave-to-class="translate-y-2 opacity-0"
    >
      <button
        v-if="!isNearBottom"
        type="button"
        class="absolute bottom-4 left-1/2 z-10 flex size-8 -translate-x-1/2 cursor-pointer items-center justify-center rounded-full border border-border bg-background text-foreground shadow-md transition-colors hover:bg-accent"
        aria-label="回到底部"
        @click="scrollToBottom(true)"
      >
        <ArrowDownIcon class="size-4" />
      </button>
    </Transition>
  </div>
</template>

<script setup lang="ts">
import type { ChatMessage } from '@/types/chat'
import { ArrowDownIcon } from '@lucide/vue'
import { nextTick, ref, watch } from 'vue'
import ChatMessageItem from './ChatMessageItem.vue'

const props = defineProps<{
  messages: ChatMessage[]
  isStreaming: boolean
}>()

const containerRef = ref<HTMLElement | null>(null)
const isNearBottom = ref(true)

function handleScroll() {
  const el = containerRef.value
  if (!el) {
    return
  }
  const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight
  isNearBottom.value = distanceFromBottom < 96
}

function scrollToBottom(smooth = true) {
  const el = containerRef.value
  if (!el) {
    return
  }
  el.scrollTo({
    top: el.scrollHeight,
    behavior: smooth ? 'smooth' : 'auto',
  })
}

watch(
  () => [
    props.messages.length,
    props.messages[props.messages.length - 1]?.content,
    props.messages[props.messages.length - 1]?.reasoning,
  ],
  () => {
    if (isNearBottom.value) {
      nextTick(() => scrollToBottom(false))
    }
  },
)

watch(
  () => props.messages.length,
  (newLen, oldLen) => {
    if (newLen > oldLen) {
      isNearBottom.value = true
      nextTick(() => scrollToBottom(true))
    }
  },
)
</script>
