<template>
  <div class="my-3 w-full rounded-xl border border-border bg-card p-3.5 text-card-foreground shadow-xs">
    <div class="flex items-center justify-between gap-3">
      <div class="flex min-w-0 items-center gap-2.5">
        <LoaderCircleIcon
          v-if="status === 'running'"
          class="size-4 shrink-0 animate-spin text-blue-500"
        />
        <CheckCircle2Icon
          v-else-if="status === 'completed'"
          class="size-4 shrink-0 text-emerald-500"
        />
        <CircleXIcon
          v-else
          class="size-4 shrink-0 text-rose-500"
        />

        <div class="flex min-w-0 flex-col">
          <span class="truncate text-sm font-medium text-foreground">
            {{ label || activeNode }}
          </span>
          <span class="truncate font-mono text-xs text-muted-foreground">
            node: {{ activeNode }}
          </span>
        </div>
      </div>

      <div class="flex shrink-0 items-center gap-2">
        <span
          v-if="workerSummary"
          class="rounded-md bg-secondary px-2 py-0.5 font-mono text-xs font-medium text-muted-foreground"
        >
          Workers {{ workerSummary }}
        </span>

        <span
          class="rounded-full px-2.5 py-0.5 text-xs font-medium"
          :class="STATUS_BADGE_MAP[status]"
        >
          {{ STATUS_TEXT_MAP[status] }}
        </span>

        <span class="w-9 text-right font-mono text-xs text-muted-foreground">
          {{ clampedProgress }}%
        </span>
      </div>
    </div>

    <!-- Progress Bar -->
    <div class="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-secondary">
      <div
        class="h-full rounded-full transition-all duration-300"
        :class="BAR_COLOR_MAP[status]"
        :style="{ width: `${clampedProgress}%` }"
      />
    </div>

    <!-- Collapsible Step Trace -->
    <div v-if="steps.length > 0" class="mt-2.5">
      <button
        type="button"
        class="inline-flex cursor-pointer items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
        @click="expanded = !expanded"
      >
        <ChevronDownIcon v-if="expanded" class="size-3.5" />
        <ChevronRightIcon v-else class="size-3.5" />
        <span>节点轨迹（{{ steps.length }}）</span>
      </button>

      <ul v-if="expanded" class="mt-2 flex flex-col gap-1.5 border-t border-border pt-2">
        <li
          v-for="step in steps"
          :key="step.node"
          class="flex items-center justify-between gap-2 text-xs"
        >
          <div class="flex min-w-0 items-center gap-2">
            <LoaderCircleIcon
              v-if="step.status === 'running'"
              class="size-3.5 shrink-0 animate-spin text-blue-500"
            />
            <CheckCircle2Icon
              v-else-if="step.status === 'completed'"
              class="size-3.5 shrink-0 text-emerald-500"
            />
            <CircleXIcon
              v-else
              class="size-3.5 shrink-0 text-rose-500"
            />
            <span class="truncate text-foreground">{{ step.label }}</span>
          </div>
          <span class="shrink-0 font-mono text-muted-foreground">{{ step.node }}</span>
        </li>
      </ul>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { NodeProgressStep } from '@/types/agent-ui'
import {
  CheckCircle2Icon,
  ChevronDownIcon,
  ChevronRightIcon,
  CircleXIcon,
  LoaderCircleIcon,
} from '@lucide/vue'
import { computed, ref } from 'vue'

const props = withDefaults(
  defineProps<{
    activeNode: string
    status: 'running' | 'completed' | 'failed'
    label: string
    progress: number
    completedWorkers?: number
    totalWorkers?: number
    steps?: NodeProgressStep[]
  }>(),
  {
    steps: () => [],
  },
)

const expanded = ref(false)

const STATUS_BADGE_MAP: Record<'running' | 'completed' | 'failed', string> = {
  running: 'bg-blue-500/10 text-blue-600 dark:text-blue-400',
  completed: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  failed: 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
}

const STATUS_TEXT_MAP: Record<'running' | 'completed' | 'failed', string> = {
  running: '执行中',
  completed: '已完成',
  failed: '执行失败',
}

const BAR_COLOR_MAP: Record<'running' | 'completed' | 'failed', string> = {
  running: 'bg-blue-500',
  completed: 'bg-emerald-500',
  failed: 'bg-rose-500',
}

const clampedProgress = computed(() =>
  Math.max(0, Math.min(100, Math.round(props.progress))),
)

const workerSummary = computed(() => {
  if (!props.totalWorkers || props.totalWorkers <= 1) {
    return ''
  }
  return `${props.completedWorkers ?? 0} / ${props.totalWorkers}`
})
</script>
