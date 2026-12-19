import type { Tokens } from 'marked'
import { Marked } from 'marked'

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
    code(token: Tokens.Code) {
      const lang = (token.lang || 'text').trim()
      const escapedCode = escapeHtml(token.text)
      const encodedRaw = encodeURIComponent(token.text)

      return `
<div class="chatgpt-code-block group/code my-4 overflow-hidden rounded-xl border border-black/[0.08] bg-[#f9f9f9] dark:border-white/[0.08] dark:bg-[#0d0d0d]">
  <div class="flex items-center justify-between bg-[#f0f0f0] px-4 py-2 text-xs text-[#5d5d5d] dark:bg-[#1e1e1e] dark:text-[#b4b4b4]">
    <span class="font-mono lowercase">${escapeHtml(lang)}</span>
    <button
      type="button"
      data-copy-code="${encodedRaw}"
      class="inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-0.5 text-xs transition-colors hover:bg-black/5 hover:text-[#0d0d0d] dark:hover:bg-white/10 dark:hover:text-white"
    >
      复制代码
    </button>
  </div>
  <pre class="overflow-x-auto p-4 text-[13.5px] leading-relaxed"><code class="font-mono text-[#0d0d0d] dark:text-[#ececec]">${escapedCode}</code></pre>
</div>`
    },
    link(token: Tokens.Link) {
      const href = token.href || '#'
      const safeHref = /^https?:\/\/|^mailto:|^\//i.test(href)
        ? href
        : '#'
      const text = this.parser.parseInline(token.tokens)
      return `<a href="${escapeHtml(safeHref)}" target="_blank" rel="noopener noreferrer" class="text-[#0d0d0d] underline decoration-[#0d0d0d]/40 underline-offset-2 transition-colors hover:decoration-[#0d0d0d] dark:text-[#ececec] dark:decoration-white/40 dark:hover:decoration-white">${text}</a>`
    },
  },
})

const BLOCK_CACHE_LIMIT = 400
const blockHtmlCache = new Map<string, string>()

export interface RenderedMarkdownBlock {
  key: string
  html: string
}

export function renderMarkdown(content: string): string {
  if (!content) {
    return ''
  }
  return markedInstance.parse(content, { async: false })
}

/**
 * 块级增量 Markdown 渲染（防流式高频闪烁）：
 * 已闭合的顶层块直接命中 LRU 缓存，流式追加时仅重新解析最后一个未闭合块。
 */
export function renderMarkdownBlocks(content: string): RenderedMarkdownBlock[] {
  if (!content) {
    return []
  }

  const tokens = markedInstance.lexer(content)
  const blocks: RenderedMarkdownBlock[] = []

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!
    if (token.type === 'space') {
      continue
    }

    const raw = token.raw
    const isLast = i === tokens.length - 1
    let html: string

    if (!isLast && blockHtmlCache.has(raw)) {
      html = blockHtmlCache.get(raw)!
    }
    else {
      html = markedInstance.parser([token])
      if (!isLast) {
        if (blockHtmlCache.size >= BLOCK_CACHE_LIMIT) {
          const oldestKey = blockHtmlCache.keys().next().value
          if (oldestKey !== undefined) {
            blockHtmlCache.delete(oldestKey)
          }
        }
        blockHtmlCache.set(raw, html)
      }
    }

    blocks.push({
      key: `${i}_${raw.length}`,
      html,
    })
  }

  return blocks
}
