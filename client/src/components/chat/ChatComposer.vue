<script setup lang="ts">
import type { ChatAttachment } from '@/types/chat'
import {
  ArrowUpIcon,
  FileTextIcon,
  GlobeIcon,
  LightbulbIcon,
  PlusIcon,
  SquareIcon,
  XIcon,
} from '@lucide/vue'
import { computed, nextTick, ref, watch } from 'vue'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { useChatStore } from '@/stores/chat'

const props = withDefaults(
  defineProps<{
    placeholder?: string
    centered?: boolean
    modelValue?: string
  }>(),
  {
    placeholder: '有问题，尽管问',
    centered: false,
    modelValue: undefined,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  'send': [content: string, attachments: ChatAttachment[]]
}>()

const chatStore = useChatStore()
const internalText = ref('')
const attachments = ref<ChatAttachment[]>([])
const textareaRef = ref<HTMLTextAreaElement | null>(null)
const fileInputRef = ref<HTMLInputElement | null>(null)
const isComposing = ref(false)

const text = computed({
  get: () => (props.modelValue !== undefined
    ? props.modelValue
    : internalText.value),
  set: (val: string) => {
    if (props.modelValue !== undefined) {
      emit('update:modelValue', val)
    }
    else {
      internalText.value = val
    }
  },
})

const canSend = computed(() => {
  return (text.value.trim().length > 0 || attachments.value.length > 0) && !chatStore.isStreaming
})

function resizeTextarea() {
  const el = textareaRef.value
  if (!el)
    return
  el.style.height = 'auto'
  const nextHeight = Math.min(el.scrollHeight, 200)
  el.style.height = `${nextHeight}px`
}

watch(text, () => {
  nextTick(resizeTextarea)
})

function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter' && !e.shiftKey && !isComposing.value) {
    e.preventDefault()
    handleSubmit()
  }
}

function handleSubmit() {
  if (chatStore.isStreaming)
    return
  const content = text.value.trim()
  if (!content && attachments.value.length === 0)
    return

  const currentAttachments = [...attachments.value]
  text.value = ''
  attachments.value = []
  nextTick(() => {
    if (textareaRef.value) {
      textareaRef.value.style.height = 'auto'
    }
  })

  emit('send', content, currentAttachments)
}

function triggerFilePicker() {
  fileInputRef.value?.click()
}

function handleFileChange(e: Event) {
  const input = e.target as HTMLInputElement
  const files = input.files
  if (!files || files.length === 0)
    return

  for (const file of Array.from(files)) {
    attachments.value.push({
      id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: file.name,
      size: file.size,
      type: file.type || 'application/octet-stream',
    })
  }
  input.value = ''
}

function removeAttachment(id: string) {
  attachments.value = attachments.value.filter(a => a.id !== id)
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024)
    return `${bytes} B`
  if (bytes < 1024 * 1024)
    return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function focus() {
  textareaRef.value?.focus()
}

defineExpose({ focus })
</script>

<template>
  <div class="w-full" :class="centered ? 'mx-auto max-w-[48rem]' : 'mx-auto max-w-[48rem]'">
    <div
      class="relative flex flex-col rounded-[28px] border border-black/[0.1] bg-[var(--composer-bg)] px-3.5 pt-3 pb-2.5 shadow-[0_2px_12px_rgba(0,0,0,0.04)] transition-shadow focus-within:border-black/[0.16] focus-within:shadow-[0_4px_20px_rgba(0,0,0,0.07)] dark:border-white/[0.1] dark:shadow-[0_2px_16px_rgba(0,0,0,0.28)] dark:focus-within:border-white/[0.18]"
    >
      <!-- Attachments Preview -->
      <div v-if="attachments.length > 0" class="mb-2 flex flex-wrap gap-2 px-1">
        <div
          v-for="item in attachments"
          :key="item.id"
          class="flex items-center gap-2 rounded-xl border border-border bg-secondary/70 px-2.5 py-1.5 text-xs"
        >
          <FileTextIcon class="size-3.5 shrink-0 text-muted-foreground" />
          <span class="max-w-[160px] truncate font-medium">{{ item.name }}</span>
          <span class="text-muted-foreground">{{ formatFileSize(item.size) }}</span>
          <button
            type="button"
            class="ml-0.5 rounded-full p-0.5 text-muted-foreground transition-colors hover:bg-black/10 hover:text-foreground dark:hover:bg-white/10"
            @click="removeAttachment(item.id)"
          >
            <XIcon class="size-3" />
          </button>
        </div>
      </div>

      <!-- Auto-growing Textarea -->
      <textarea
        ref="textareaRef"
        v-model="text"
        rows="1"
        :placeholder="placeholder"
        class="max-h-[200px] min-h-[28px] w-full resize-none bg-transparent px-1.5 py-0.5 text-[15.5px] leading-6 text-foreground placeholder:text-muted-foreground/80 focus:outline-none"
        @keydown="handleKeydown"
        @compositionstart="isComposing = true"
        @compositionend="isComposing = false"
      />

      <!-- Bottom Toolbar -->
      <div class="mt-2 flex items-center justify-between gap-2">
        <div class="flex items-center gap-1.5">
          <!-- Attach File -->
          <input
            ref="fileInputRef"
            type="file"
            multiple
            class="hidden"
            @change="handleFileChange"
          >
          <Tooltip>
            <TooltipTrigger as-child>
              <button
                type="button"
                class="flex size-9 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-black/[0.06] hover:text-foreground dark:hover:bg-white/[0.08]"
                aria-label="添加附件"
                @click="triggerFilePicker"
              >
                <PlusIcon class="size-[18px]" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="top">
              添加文件或图片
            </TooltipContent>
          </Tooltip>

          <!-- Web Search Pill -->
          <button
            type="button"
            class="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors"
            :class="
              chatStore.webSearchEnabled
                ? 'border-[#0b57d0]/25 bg-[#e8f0fe] text-[#0b57d0] dark:border-[#60a5fa]/30 dark:bg-[#1e3a5f]/50 dark:text-[#60a5fa]'
                : 'border-border bg-transparent text-muted-foreground hover:bg-black/[0.04] hover:text-foreground dark:hover:bg-white/[0.06]'
            "
            @click="chatStore.webSearchEnabled = !chatStore.webSearchEnabled"
          >
            <GlobeIcon class="size-4" />
            <span>联网搜索</span>
          </button>

          <!-- Deep Think Pill -->
          <button
            type="button"
            class="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors"
            :class="
              chatStore.deepThinkEnabled
                ? 'border-[#0b57d0]/25 bg-[#e8f0fe] text-[#0b57d0] dark:border-[#60a5fa]/30 dark:bg-[#1e3a5f]/50 dark:text-[#60a5fa]'
                : 'border-border bg-transparent text-muted-foreground hover:bg-black/[0.04] hover:text-foreground dark:hover:bg-white/[0.06]'
            "
            @click="chatStore.deepThinkEnabled = !chatStore.deepThinkEnabled"
          >
            <LightbulbIcon class="size-4" />
            <span>深度思考</span>
          </button>
        </div>

        <!-- Send / Stop Button -->
        <div class="flex items-center">
          <Tooltip v-if="chatStore.isStreaming">
            <TooltipTrigger as-child>
              <button
                type="button"
                class="flex size-9 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground transition-opacity hover:opacity-85"
                aria-label="停止生成"
                @click="chatStore.stopGeneration()"
              >
                <SquareIcon class="size-3.5 fill-current" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="top">
              停止生成
            </TooltipContent>
          </Tooltip>

          <Tooltip v-else>
            <TooltipTrigger as-child>
              <button
                type="button"
                :disabled="!canSend"
                class="flex size-9 items-center justify-center rounded-full transition-all"
                :class="
                  canSend
                    ? 'cursor-pointer bg-primary text-primary-foreground hover:opacity-85'
                    : 'cursor-not-allowed bg-black/[0.08] text-muted-foreground/60 dark:bg-white/[0.1]'
                "
                aria-label="发送消息"
                @click="handleSubmit"
              >
                <ArrowUpIcon class="size-[18px] stroke-[2.25]" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="top">
              发送 (Enter)
            </TooltipContent>
          </Tooltip>
        </div>
      </div>
    </div>
  </div>
</template>
