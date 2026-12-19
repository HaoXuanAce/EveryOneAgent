<template>
  <div class="my-3 w-full rounded-xl border border-border bg-card p-4 text-card-foreground shadow-xs">
    <div class="mb-3 flex items-center justify-between gap-2">
      <div class="flex min-w-0 items-center gap-2">
        <HistoryIcon class="size-4 shrink-0 text-foreground" />
        <h3 class="truncate text-sm font-semibold text-foreground">
          历史 Checkpoint 审计与分叉时间轴
        </h3>
      </div>
      <span class="shrink-0 font-mono text-xs text-muted-foreground">
        {{ checkpoints.length }} 个快照
      </span>
    </div>

    <p
      v-if="errorMessage"
      class="mb-3 rounded-lg border border-rose-500/25 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-600 dark:text-rose-400"
    >
      {{ errorMessage }}
    </p>

    <ol class="relative flex flex-col gap-3 border-l border-border pl-4">
      <li
        v-for="item in checkpoints"
        :key="item.checkpointId"
        class="relative flex flex-col gap-1.5"
      >
        <!-- Timeline Dot -->
        <span
          class="absolute top-1.5 -left-[21px] size-2.5 rounded-full border-2 border-card"
          :class="
            lastForkedCheckpointId === item.checkpointId
              ? 'bg-emerald-500'
              : item.forkable
                ? 'bg-primary'
                : 'bg-muted-foreground/50'
          "
        />

        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="rounded bg-secondary px-1.5 py-0.5 font-mono text-[11px] font-medium text-foreground">
                Step {{ item.step }}
              </span>
              <span class="font-mono text-xs font-medium text-foreground">
                {{ item.node }}
              </span>
              <span class="text-[11px] text-muted-foreground">
                {{ item.timestamp }}
              </span>
            </div>
            <p class="mt-1 text-xs leading-relaxed text-muted-foreground">
              {{ item.summary }}
            </p>
          </div>

          <div class="flex shrink-0 items-center gap-1.5">
            <span
              v-if="lastForkedCheckpointId === item.checkpointId"
              class="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400"
            >
              <CheckCircle2Icon class="size-3" />
              <span>已发起分叉</span>
            </span>

            <button
              v-if="item.forkable"
              type="button"
              :disabled="Boolean(submittingCheckpointId)"
              class="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
              @click="toggleForkEditor(item)"
            >
              <GitForkIcon class="size-3.5" />
              <span>{{ expandedCheckpointId === item.checkpointId ? '收起' : '从此分叉' }}</span>
            </button>
          </div>
        </div>

        <!-- Inline Fork Patch Editor -->
        <div
          v-if="expandedCheckpointId === item.checkpointId"
          class="mt-1.5 flex flex-col gap-2 rounded-lg border border-border bg-secondary/40 p-3"
        >
          <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              v-model="patchAmount"
              type="text"
              placeholder="可选：覆盖金额 / 参数值（如 50000）"
              class="h-8 rounded-md border border-input bg-background px-2.5 text-xs text-foreground focus:border-ring focus:outline-none"
            >
            <input
              v-model="forkReason"
              type="text"
              placeholder="可选：分叉重算备注说明"
              class="h-8 rounded-md border border-input bg-background px-2.5 text-xs text-foreground focus:border-ring focus:outline-none"
            >
          </div>

          <div class="flex items-center justify-between gap-2">
            <span class="truncate font-mono text-[11px] text-muted-foreground">
              checkpoint: {{ item.checkpointId }}
            </span>
            <button
              type="button"
              :disabled="submittingCheckpointId === item.checkpointId"
              class="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              @click="submitFork(item)"
            >
              <LoaderCircleIcon
                v-if="submittingCheckpointId === item.checkpointId"
                class="size-3 animate-spin"
              />
              <span>确认分叉重算</span>
            </button>
          </div>
        </div>
      </li>
    </ol>
  </div>
</template>

<script setup lang="ts">
import type { CheckpointItem } from '@everyone-agent/shared'
import type { UiActionEvent } from '@/types/agent-ui'
import { CheckCircle2Icon, GitForkIcon, HistoryIcon, LoaderCircleIcon } from '@lucide/vue'
import { ref } from 'vue'

const props = withDefaults(
  defineProps<{
    blockId: string
    threadId: string
    checkpoints: CheckpointItem[]
    submittingCheckpointId?: string | null
    lastForkedCheckpointId?: string | null
    errorMessage?: string
  }>(),
  {
    submittingCheckpointId: null,
    lastForkedCheckpointId: null,
  },
)

const emit = defineEmits<{
  action: [event: UiActionEvent]
}>()

const expandedCheckpointId = ref<string | null>(null)
const patchAmount = ref('')
const forkReason = ref('')

function toggleForkEditor(item: CheckpointItem) {
  if (!item.forkable || props.submittingCheckpointId) {
    return
  }

  if (expandedCheckpointId.value === item.checkpointId) {
    expandedCheckpointId.value = null
    return
  }

  expandedCheckpointId.value = item.checkpointId
  patchAmount.value = ''
  forkReason.value = ''
}

function submitFork(item: CheckpointItem) {
  if (props.submittingCheckpointId) {
    return
  }

  const patchValues: Record<string, unknown> = {}
  if (patchAmount.value.trim()) {
    const parsedNum = Number(patchAmount.value.trim())
    patchValues.approvedAmount = Number.isNaN(parsedNum)
      ? patchAmount.value.trim()
      : parsedNum
  }

  emit('action', {
    type: 'fork_checkpoint',
    blockId: props.blockId,
    threadId: props.threadId,
    checkpointId: item.checkpointId,
    asNode: item.node,
    ...(Object.keys(patchValues).length > 0
      ? { patchValues }
      : {}),
    ...(forkReason.value.trim()
      ? {
          reason: forkReason.value.trim(),
        }
      : {}),
  })
}
</script>
