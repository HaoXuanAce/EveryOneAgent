<template>
  <div class="prose w-full max-w-none min-w-0 break-words prose-neutral dark:prose-invert">
    <div
      v-for="(block, idx) in blocks"
      :key="idx"
      v-memo="[
        block.raw,
        block.kind === 'code' ? copiedIndex === idx : false,
        block.kind === 'mermaid' ? block.isClosed : true,
      ]"
    >
      <!-- 1. Mermaid 流程图块（带未闭合保护与 SVG 缓存） -->
      <MermaidBlock
        v-if="block.kind === 'mermaid'"
        :code="block.code"
        :is-closed="block.isClosed"
      />

      <!-- 2. 高亮代码块（highlight.js github-dark + 一键复制） -->
      <div
        v-else-if="block.kind === 'code'"
        class="not-prose my-4 w-full overflow-hidden rounded-xl border border-border bg-zinc-950 text-zinc-100"
      >
        <div class="flex items-center justify-between border-b border-zinc-800 bg-zinc-900 px-4 py-2 text-xs text-zinc-400">
          <span class="font-mono lowercase">{{ block.lang }}</span>
          <button
            type="button"
            class="inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-0.5 text-xs text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-white"
            @click="copyCodeBlock(block.code, idx)"
          >
            <CheckIcon v-if="copiedIndex === idx" class="size-3.5 text-emerald-400" />
            <CopyIcon v-else class="size-3.5" />
            <span>{{ copiedIndex === idx ? '已复制' : '复制代码' }}</span>
          </button>
        </div>
        <pre class="overflow-x-auto p-4 text-sm leading-relaxed"><code class="hljs font-mono" v-html="block.highlightedHtml" /></pre>
      </div>

      <!-- 3. 宽表格横向滚动容器 -->
      <div
        v-else-if="block.kind === 'table'"
        class="my-3 w-full overflow-x-auto"
        v-html="block.html"
      />

      <!-- 4. 常规 Markdown 块（v-memo 冻结已完成块，杜绝闪烁） -->
      <div
        v-else
        v-html="block.html"
      />
    </div>

    <!-- 流式生成期间的打字机闪烁光标 -->
    <span
      v-if="streaming"
      aria-hidden="true"
      class="ml-0.5 inline-block animate-pulse align-baseline font-mono text-foreground"
    >▍</span>
  </div>
</template>

<script setup lang="ts">
import type { Token, Tokens } from 'marked'
import { CheckIcon, CopyIcon } from '@lucide/vue'
import { useClipboard } from '@vueuse/core'
import hljs from 'highlight.js'
import { Marked } from 'marked'
import { computed, ref } from 'vue'
import MermaidBlock from '@/components/MermaidBlock/MermaidBlock.vue'
import 'highlight.js/styles/github-dark.css'

const {
  content,
  streaming = false,
} = defineProps<{
  content: string
  streaming?: boolean
}>()

const MAX_BLOCK_CACHE_SIZE = 500
const blockHtmlCache = new Map<string, string>()

function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll('\'', '&#39;')
}

const markedInstance = new Marked({
  gfm: true,
  breaks: true,
})

markedInstance.use({
  renderer: {
    html(token: Tokens.HTML | Tokens.Tag) {
      return escapeHtml(token.raw)
    },
    link(token: Tokens.Link) {
      const href = token.href || '#'
      const safeHref = /^https?:\/\/|^mailto:|^\//i.test(href)
        ? href
        : '#'
      const text = this.parser.parseInline(token.tokens)
      return `<a href="${escapeHtml(safeHref)}" target="_blank" rel="noopener noreferrer" class="underline underline-offset-2">${text}</a>`
    },
  },
})

function highlightCode(code: string, lang: string): string {
  const normalized = lang.trim().toLowerCase()
  if (normalized && hljs.getLanguage(normalized)) {
    return hljs.highlight(code, { language: normalized, ignoreIllegals: true }).value
  }
  return hljs.highlightAuto(code).value
}

function parseTokenHtmlCached(token: Token, cacheable: boolean): string {
  const key = token.raw
  if (cacheable && blockHtmlCache.has(key)) {
    return blockHtmlCache.get(key)!
  }

  const html = markedInstance.parser([token])

  if (cacheable) {
    if (blockHtmlCache.size >= MAX_BLOCK_CACHE_SIZE) {
      const oldestKey = blockHtmlCache.keys().next().value
      if (oldestKey !== undefined) {
        blockHtmlCache.delete(oldestKey)
      }
    }
    blockHtmlCache.set(key, html)
  }

  return html
}

type ParsedBlock
  = | {
    kind: 'mermaid'
    raw: string
    code: string
    isClosed: boolean
  }
  | {
    kind: 'code'
    raw: string
    lang: string
    code: string
    highlightedHtml: string
  }
  | {
    kind: 'table'
    raw: string
    html: string
  }
  | {
    kind: 'html'
    raw: string
    html: string
  }

const { copy, copied } = useClipboard({ copiedDuring: 1500 })
const lastCopiedIndex = ref<number | null>(null)
const copiedIndex = computed(() => (copied.value ? lastCopiedIndex.value : null))

const blocks = computed<ParsedBlock[]>(() => {
  if (!content) {
    return []
  }

  const rawTokens = markedInstance.lexer(content)
  const nonSpaceTokens = rawTokens.filter(t => t.type !== 'space')
  const lastIdx = nonSpaceTokens.length - 1

  return nonSpaceTokens.map((token, idx): ParsedBlock => {
    const isStable = idx < lastIdx || !streaming

    if (token.type === 'code') {
      const codeToken = token as Tokens.Code
      const lang = (codeToken.lang ?? 'text').trim().toLowerCase()

      if (lang === 'mermaid') {
        const fenceCount = (codeToken.raw.match(/(?:^|\n)```/g) ?? []).length
        return {
          kind: 'mermaid',
          raw: codeToken.raw,
          code: codeToken.text,
          isClosed: fenceCount >= 2 || !streaming,
        }
      }

      return {
        kind: 'code',
        raw: codeToken.raw,
        lang,
        code: codeToken.text,
        highlightedHtml: highlightCode(codeToken.text, lang),
      }
    }

    const html = parseTokenHtmlCached(token, isStable)

    if (token.type === 'table') {
      return {
        kind: 'table',
        raw: token.raw,
        html,
      }
    }

    return {
      kind: 'html',
      raw: token.raw,
      html,
    }
  })
})

function copyCodeBlock(code: string, idx: number) {
  lastCopiedIndex.value = idx
  void copy(code)
}
</script>
