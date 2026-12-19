<template>
  <div class="my-4 w-full overflow-hidden rounded-xl border border-border bg-card">
    <!-- Header Bar -->
    <div class="flex items-center justify-between gap-2 border-b border-border bg-secondary/70 px-3.5 py-2 text-xs text-muted-foreground">
      <div class="flex min-w-0 items-center gap-2">
        <LoaderCircleIcon v-if="!isClosed || isRendering" class="size-3.5 shrink-0 animate-spin text-foreground" />
        <GitBranchIcon v-else class="size-3.5 shrink-0 text-foreground" />
        <span class="truncate font-medium text-foreground">
          {{ isClosed ? title : '正在流式生成 Mermaid 拓扑图…' }}
        </span>
      </div>

      <div class="flex shrink-0 items-center gap-1">
        <button
          v-if="isClosed && renderedSvg && !renderError"
          type="button"
          class="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          @click="toggleViewMode"
        >
          <CodeIcon v-if="viewMode === 'diagram'" class="size-3.5" />
          <EyeIcon v-else class="size-3.5" />
          <span>{{ viewMode === 'diagram' ? '查看源码' : '查看图形' }}</span>
        </button>

        <button
          type="button"
          class="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          @click="copySource"
        >
          <CheckIcon v-if="copied" class="size-3.5 text-emerald-600" />
          <CopyIcon v-else class="size-3.5" />
          <span>{{ copied ? '已复制' : '复制' }}</span>
        </button>
      </div>
    </div>

    <!-- Unclosed Streaming Skeleton: NEVER calls mermaid.render() -->
    <div v-if="!isClosed" class="bg-zinc-950 p-4 text-zinc-100">
      <pre class="max-h-72 overflow-auto font-mono text-xs leading-relaxed"><code>{{ code }}</code></pre>
    </div>

    <!-- Render Error Graceful Fallback -->
    <div v-else-if="renderError" class="flex flex-col">
      <div class="flex items-center gap-2 border-b border-amber-500/20 bg-amber-500/10 px-4 py-2 text-xs text-amber-700 dark:text-amber-300">
        <TriangleAlertIcon class="size-3.5 shrink-0" />
        <span class="truncate">图表语法暂无法渲染，已降级展示源码：{{ renderError }}</span>
      </div>
      <div class="bg-zinc-950 p-4 text-zinc-100">
        <pre class="max-h-80 overflow-auto font-mono text-xs leading-relaxed"><code>{{ code }}</code></pre>
      </div>
    </div>

    <!-- Rendered SVG Diagram -->
    <div
      v-else-if="viewMode === 'diagram' && renderedSvg"
      class="mermaid-svg-wrap flex w-full justify-center overflow-x-auto bg-background p-4"
      v-html="renderedSvg"
    />

    <!-- Source Mode -->
    <div v-else class="bg-zinc-950 p-4 text-zinc-100">
      <pre class="max-h-80 overflow-auto font-mono text-xs leading-relaxed"><code>{{ code }}</code></pre>
    </div>
  </div>
</template>

<script setup lang="ts">
import {
  CheckIcon,
  CodeIcon,
  CopyIcon,
  EyeIcon,
  GitBranchIcon,
  LoaderCircleIcon,
  TriangleAlertIcon,
} from '@lucide/vue'
import mermaid from 'mermaid'
import { computed, ref, watch } from 'vue'

const {
  code,
  isClosed,
  title = 'Mermaid 拓扑图',
} = defineProps<{
  code: string
  isClosed: boolean
  title?: string
}>()

const MAX_SVG_CACHE_SIZE = 200
const svgCache = new Map<string, string>()
let mermaidInitialized = false
let renderUidCounter = 0

function ensureMermaidInit() {
  if (mermaidInitialized) {
    return
  }
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: 'neutral',
  })
  mermaidInitialized = true
}

const renderedSvg = ref('')
const renderError = ref<string | null>(null)
const isRendering = ref(false)
const viewMode = ref<'diagram' | 'source'>('diagram')
const copied = ref(false)

const normalizedCode = computed(() => code.trim())

async function renderDiagram() {
  const source = normalizedCode.value
  if (!isClosed || !source) {
    return
  }

  const cached = svgCache.get(source)
  if (cached) {
    renderedSvg.value = cached
    renderError.value = null
    return
  }

  ensureMermaidInit()
  isRendering.value = true
  renderError.value = null

  try {
    const id = `mermaid_svg_${++renderUidCounter}_${Date.now()}`
    const { svg } = await mermaid.render(id, source)

    if (svgCache.size >= MAX_SVG_CACHE_SIZE) {
      const oldestKey = svgCache.keys().next().value
      if (oldestKey !== undefined) {
        svgCache.delete(oldestKey)
      }
    }
    svgCache.set(source, svg)
    renderedSvg.value = svg
  }
  catch (err) {
    renderError.value = err instanceof Error
      ? err.message
      : 'Mermaid 语法解析失败'
    renderedSvg.value = ''
  }
  finally {
    isRendering.value = false
  }
}

watch(
  () => [isClosed, normalizedCode.value] as const,
  ([closed]) => {
    if (closed) {
      void renderDiagram()
    }
  },
  { immediate: true },
)

function toggleViewMode() {
  viewMode.value = viewMode.value === 'diagram'
    ? 'source'
    : 'diagram'
}

async function copySource() {
  try {
    await navigator.clipboard.writeText(code)
    copied.value = true
    setTimeout(() => {
      copied.value = false
    }, 1500)
  }
  catch {
  // ignore clipboard errors
  }
}
</script>

<style scoped>
.mermaid-svg-wrap :deep(svg) {
  max-width: 100%;
  height: auto;
}
</style>
