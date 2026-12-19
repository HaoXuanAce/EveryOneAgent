<template>
  <!-- USER MESSAGE -->
  <article
    v-if="message.role === 'user'"
    class="group flex w-full flex-col items-end py-3"
  >
    <!-- Inline Edit Mode -->
    <div
      v-if="isEditing"
      class="w-full max-w-[85%] rounded-3xl border border-border bg-secondary/70 p-3.5"
    >
      <textarea
        ref="editTextareaRef"
        v-model="editText"
        rows="3"
        class="w-full resize-none bg-transparent text-[15.5px] leading-6 text-foreground focus:outline-none"
        @keydown.esc="cancelEdit"
      />
      <div class="mt-2 flex justify-end gap-2">
        <button
          type="button"
          class="cursor-pointer rounded-full border border-border bg-background px-3.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
          @click="cancelEdit"
        >
          取消
        </button>
        <button
          type="button"
          class="cursor-pointer rounded-full bg-primary px-3.5 py-1.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-85"
          @click="submitEdit"
        >
          发送
        </button>
      </div>
    </div>

    <!-- Normal User Bubble -->
    <template v-else>
      <div
        v-if="message.attachments && message.attachments.length > 0"
        class="mb-1.5 flex max-w-[75%] flex-wrap justify-end gap-1.5"
      >
        <div
          v-for="att in message.attachments"
          :key="att.id"
          class="inline-flex items-center gap-1.5 rounded-xl border border-border bg-secondary/60 px-2.5 py-1 text-xs text-muted-foreground"
        >
          <FileTextIcon class="size-3.5" />
          <span class="max-w-[180px] truncate">{{ att.name }}</span>
        </div>
      </div>

      <div
        v-if="message.content"
        class="max-w-[78%] rounded-3xl bg-[var(--user-bubble)] px-5 py-2.5 text-[15.5px] leading-7 whitespace-pre-wrap text-foreground"
      >
        {{ message.content }}
      </div>

      <!-- User Hover Actions -->
      <div
        class="mt-1 flex items-center gap-0.5 pr-1 opacity-0 transition-opacity group-hover:opacity-100"
      >
        <Tooltip>
          <TooltipTrigger as-child>
            <button
              type="button"
              class="flex size-7 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              aria-label="复制"
              @click="copyMessage"
            >
              <CheckIcon v-if="copied" class="size-3.5" />
              <CopyIcon v-else class="size-3.5" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="bottom">
            {{ copied ? '已复制' : '复制' }}
          </TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger as-child>
            <button
              type="button"
              :disabled="chatStore.isStreaming"
              class="flex size-7 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
              aria-label="编辑消息"
              @click="startEdit"
            >
              <PencilIcon class="size-3.5" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="bottom">
            编辑消息
          </TooltipContent>
        </Tooltip>
      </div>
    </template>
  </article>

  <!-- ASSISTANT MESSAGE -->
  <article v-else class="group flex w-full flex-col py-3">
    <!-- Tool Calls Trace (LangGraph ToolNode status) -->
    <div
      v-if="message.toolCalls && message.toolCalls.length > 0"
      class="mb-2.5 flex flex-wrap gap-2"
    >
      <div
        v-for="tool in message.toolCalls"
        :key="tool.id"
        class="inline-flex items-center gap-2 rounded-full border border-border bg-secondary/50 px-3 py-1 text-xs text-muted-foreground"
      >
        <LoaderCircleIcon
          v-if="tool.status === 'running'"
          class="size-3.5 animate-spin text-foreground"
        />
        <GlobeIcon v-else class="size-3.5 text-foreground" />
        <span>{{ tool.summary || tool.name }}</span>
      </div>
    </div>

    <!-- Collapsible Reasoning Block -->
    <div v-if="message.reasoning" class="mb-3">
      <button
        type="button"
        class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg py-1 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground"
        @click="reasoningExpanded = !reasoningExpanded"
      >
        <ChevronDownIcon v-if="reasoningExpanded" class="size-4" />
        <ChevronRightIcon v-else class="size-4" />
        <span>{{ reasoningLabel }}</span>
      </button>

      <div
        v-if="reasoningExpanded"
        class="mt-1.5 border-l-2 border-border pl-3.5 text-[13.5px] leading-relaxed whitespace-pre-wrap text-muted-foreground"
      >
        {{ message.reasoning }}
      </div>
    </div>

    <!-- Main Markdown Content (Incremental Block Rendering) -->
    <div
      v-if="renderedBlocks.length > 0"
      class="chatgpt-markdown text-foreground"
      @click="handleMarkdownClick"
    >
      <div
        v-for="block in renderedBlocks"
        :key="block.key"
        v-html="block.html"
      />
    </div>

    <!-- Initial Streaming Pulse Indicator -->
    <div
      v-if="message.isStreaming && !message.content && !message.reasoning"
      class="flex items-center py-2"
    >
      <span class="inline-block size-3 animate-pulse rounded-full bg-foreground/80" />
    </div>

    <!-- Assistant Action Bar -->
    <div
      v-if="!message.isStreaming && message.content"
      class="mt-2 flex items-center gap-0.5 text-muted-foreground transition-opacity"
      :class="isLast ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'"
    >
      <Tooltip>
        <TooltipTrigger as-child>
          <button
            type="button"
            class="flex size-8 cursor-pointer items-center justify-center rounded-lg transition-colors hover:bg-accent hover:text-foreground"
            aria-label="复制回复"
            @click="copyMessage"
          >
            <CheckIcon v-if="copied" class="size-4" />
            <CopyIcon v-else class="size-4" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom">
          {{ copied ? '已复制' : '复制' }}
        </TooltipContent>
      </Tooltip>

      <Tooltip>
        <TooltipTrigger as-child>
          <button
            type="button"
            class="flex size-8 cursor-pointer items-center justify-center rounded-lg transition-colors hover:bg-accent hover:text-foreground"
            :class="message.feedback === 'up' ? 'text-foreground' : ''"
            aria-label="有帮助"
            @click="chatStore.setMessageFeedback(message.id, 'up')"
          >
            <ThumbsUpIcon class="size-4" :class="message.feedback === 'up' ? 'fill-current' : ''" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom">
          有帮助
        </TooltipContent>
      </Tooltip>

      <Tooltip>
        <TooltipTrigger as-child>
          <button
            type="button"
            class="flex size-8 cursor-pointer items-center justify-center rounded-lg transition-colors hover:bg-accent hover:text-foreground"
            :class="message.feedback === 'down' ? 'text-foreground' : ''"
            aria-label="没有帮助"
            @click="chatStore.setMessageFeedback(message.id, 'down')"
          >
            <ThumbsDownIcon
              class="size-4"
              :class="message.feedback === 'down' ? 'fill-current' : ''"
            />
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom">
          没有帮助
        </TooltipContent>
      </Tooltip>

      <Tooltip>
        <TooltipTrigger as-child>
          <button
            type="button"
            :disabled="chatStore.isStreaming"
            class="flex size-8 cursor-pointer items-center justify-center rounded-lg transition-colors hover:bg-accent hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
            aria-label="重新生成"
            @click="chatStore.regenerateMessage(message.id)"
          >
            <RotateCcwIcon class="size-4" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom">
          重新生成
        </TooltipContent>
      </Tooltip>
    </div>
  </article>
</template>

<script setup lang="ts">
import type { ChatMessage } from '@/types/chat'
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CopyIcon,
  FileTextIcon,
  GlobeIcon,
  LoaderCircleIcon,
  PencilIcon,
  RotateCcwIcon,
  ThumbsDownIcon,
  ThumbsUpIcon,
} from '@lucide/vue'
import { computed, nextTick, ref, watch } from 'vue'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useChatStore } from '@/stores/chat'
import { renderMarkdownBlocks } from '@/utils/markdown'

const props = defineProps<{
  message: ChatMessage
  isLast: boolean
}>()

const chatStore = useChatStore()

const copied = ref(false)
const isEditing = ref(false)
const editText = ref('')
const editTextareaRef = ref<HTMLTextAreaElement | null>(null)
const reasoningExpanded = ref(false)

// Auto-expand reasoning while actively streaming reasoning before answer starts
watch(
  () => [
    props.message.isStreaming,
    Boolean(props.message.reasoning),
    Boolean(props.message.content),
  ],
  ([streaming, hasReasoning, hasContent]) => {
    if (streaming && hasReasoning && !hasContent) {
      reasoningExpanded.value = true
    }
    else if (!streaming && hasReasoning && hasContent) {
      reasoningExpanded.value = false
    }
  },
  { immediate: true },
)

const renderedBlocks = computed(() => renderMarkdownBlocks(props.message.content))

const reasoningLabel = computed(() => {
  if (props.message.isStreaming && !props.message.content) {
    return '正在思考…'
  }
  const ms = props.message.reasoningDurationMs
  if (ms && ms > 0) {
    const sec = Math.max(1, Math.round(ms / 1000))
    return `已思考 ${sec} 秒`
  }
  return '思考过程'
})

async function copyMessage() {
  try {
    await navigator.clipboard.writeText(props.message.content)
    copied.value = true
    setTimeout(() => {
      copied.value = false
    }, 1800)
  }
  catch {
  // ignore clipboard errors
  }
}

async function handleMarkdownClick(e: MouseEvent) {
  const target = e.target as HTMLElement | null
  const btn = target?.closest<HTMLButtonElement>('button[data-copy-code]')
  if (!btn) {
    return
  }

  const raw = decodeURIComponent(btn.dataset.copyCode || '')
  try {
    await navigator.clipboard.writeText(raw)
    const original = btn.textContent
    btn.textContent = '已复制'
    setTimeout(() => {
      btn.textContent = original || '复制代码'
    }, 1600)
  }
  catch {
    // ignore clipboard errors
  }
}

function startEdit() {
  editText.value = props.message.content
  isEditing.value = true
  nextTick(() => {
    editTextareaRef.value?.focus()
  })
}

function cancelEdit() {
  isEditing.value = false
}

function submitEdit() {
  const next = editText.value.trim()
  if (!next) {
    return
  }
  isEditing.value = false
  chatStore.editUserMessageAndResend(props.message.id, next)
}
</script>
