<script setup lang="ts">
import type { RiskLevel } from '@/types/agent-ui'
import {
  CheckIcon,
  CopyIcon,
  ShieldAlertIcon,
  SparklesIcon,
} from '@lucide/vue'
import { ref } from 'vue'

const props = withDefaults(
  defineProps<{
    title: string
    riskLevel: RiskLevel
    clauseRef?: string
    excerpt: string
    matchedPolicies?: string[]
    suggestion: string
  }>(),
  {
    matchedPolicies: () => [],
  },
)

const RISK_BORDER_MAP: Record<RiskLevel, string> = {
  HIGH: 'border-l-rose-500',
  MEDIUM: 'border-l-amber-500',
  LOW: 'border-l-emerald-500',
}

const RISK_BADGE_MAP: Record<RiskLevel, string> = {
  HIGH: 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
  MEDIUM: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
  LOW: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
}

const RISK_LABEL_MAP: Record<RiskLevel, string> = {
  HIGH: '高风险',
  MEDIUM: '中风险',
  LOW: '低风险',
}

const copied = ref(false)

async function copySuggestion() {
  if (!props.suggestion)
    return
  try {
    await navigator.clipboard.writeText(props.suggestion)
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

<template>
  <div
    class="my-3 w-full overflow-hidden rounded-xl border border-border border-l-4 bg-card p-4 text-card-foreground shadow-xs"
    :class="RISK_BORDER_MAP[riskLevel]"
  >
    <!-- Header -->
    <div class="flex items-start justify-between gap-3">
      <div class="flex min-w-0 items-center gap-2">
        <ShieldAlertIcon class="size-4 shrink-0 text-foreground" />
        <h3 class="truncate text-sm font-semibold text-foreground">
          {{ title }}
        </h3>
        <span
          v-if="clauseRef"
          class="shrink-0 rounded bg-secondary px-1.5 py-0.5 font-mono text-xs text-muted-foreground"
        >
          {{ clauseRef }}
        </span>
      </div>

      <span
        class="shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium"
        :class="RISK_BADGE_MAP[riskLevel]"
      >
        {{ RISK_LABEL_MAP[riskLevel] }}
      </span>
    </div>

    <!-- Original Clause Excerpt -->
    <div
      v-if="excerpt"
      class="mt-3 rounded-lg border border-border bg-secondary/50 px-3 py-2.5 text-xs leading-relaxed text-muted-foreground"
    >
      <div class="mb-1 text-[11px] font-medium text-foreground/80">
        原文摘录
      </div>
      <p class="whitespace-pre-wrap">
        {{ excerpt }}
      </p>
    </div>

    <!-- Matched Policies / Red Lines -->
    <div v-if="matchedPolicies.length > 0" class="mt-3 flex flex-wrap gap-1.5">
      <span
        v-for="policy in matchedPolicies"
        :key="policy"
        class="rounded-md border border-border bg-background px-2 py-0.5 text-xs text-muted-foreground"
      >
        命中红线：{{ policy }}
      </span>
    </div>

    <!-- AI Revision Suggestion -->
    <div v-if="suggestion" class="mt-3 rounded-lg border border-border bg-background p-3">
      <div class="mb-1.5 flex items-center justify-between gap-2">
        <div class="flex items-center gap-1.5 text-xs font-medium text-foreground">
          <SparklesIcon class="size-3.5 text-emerald-500" />
          <span>AI 修订建议</span>
        </div>

        <button
          type="button"
          class="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          @click="copySuggestion"
        >
          <CheckIcon v-if="copied" class="size-3.5 text-emerald-600" />
          <CopyIcon v-else class="size-3.5" />
          <span>{{ copied ? '已复制建议' : '复制建议' }}</span>
        </button>
      </div>
      <p class="text-xs leading-relaxed whitespace-pre-wrap text-foreground/90">
        {{ suggestion }}
      </p>
    </div>
  </div>
</template>
