<script setup lang="ts">
import type { ChatAttachment } from '@/types/chat'
import {
  CodeIcon,
  FileTextIcon,
  LightbulbIcon,
  SparklesIcon,
} from '@lucide/vue'
import { onMounted, ref } from 'vue'
import ChatComposer from './ChatComposer.vue'

const emit = defineEmits<{
  send: [content: string, attachments: ChatAttachment[]]
}>()

const draft = ref('')
const composerRef = ref<InstanceType<typeof ChatComposer> | null>(null)

onMounted(() => {
  composerRef.value?.focus()
})

const suggestions = [
  {
    label: '编写 LangGraph 代码',
    prompt: '帮我写一个 NestJS + LangGraph 的流式对话 Agent 示例，包含工具调用和状态持久化',
    icon: CodeIcon,
    colorClass: 'text-emerald-500',
  },
  {
    label: '架构设计评审',
    prompt: '如何设计高并发企业级 AI Agent 的多模型路由与降级重试机制？',
    icon: SparklesIcon,
    colorClass: 'text-violet-500',
  },
  {
    label: '总结技术方案',
    prompt: '总结一下生产环境 RAG 系统中 Hybrid Search 与 Rerank 的核心流程',
    icon: FileTextIcon,
    colorClass: 'text-amber-500',
  },
  {
    label: '头脑风暴',
    prompt: '给我 5 个能让企业内部知识库 Agent 显著提升员工效率的落地场景',
    icon: LightbulbIcon,
    colorClass: 'text-sky-500',
  },
]

function useSuggestion(prompt: string) {
  emit('send', prompt, [])
}
</script>

<template>
  <div class="flex flex-1 flex-col items-center justify-center px-4 pb-16">
    <div class="flex w-full max-w-[48rem] flex-col items-center">
      <!-- ChatGPT Iconic Centered Heading -->
      <h1
        class="mb-7 text-center text-[28px] font-semibold tracking-[-0.02em] text-foreground sm:text-[32px]"
      >
        有什么我可以帮你的？
      </h1>

      <!-- Centered Floating Composer -->
      <ChatComposer
        ref="composerRef"
        v-model="draft"
        centered
        @send="(content, attachments) => emit('send', content, attachments)"
      />

      <!-- Subtle Suggestion Pills -->
      <div class="mt-5 flex flex-wrap items-center justify-center gap-2">
        <button
          v-for="item in suggestions"
          :key="item.label"
          type="button"
          class="inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border border-border bg-background px-3.5 text-[13px] text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          @click="useSuggestion(item.prompt)"
        >
          <component :is="item.icon" class="size-4" :class="item.colorClass" />
          <span>{{ item.label }}</span>
        </button>
      </div>
    </div>
  </div>
</template>
