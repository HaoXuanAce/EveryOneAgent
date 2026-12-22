<template>
  <div
    class="my-3 w-full overflow-hidden rounded-xl border p-4 shadow-xs transition-colors"
    :class="
      resolved
        ? 'border-emerald-500/40 bg-emerald-500/5 text-card-foreground'
        : 'border-border bg-card text-card-foreground'
    "
  >
    <!-- Header -->
    <div class="flex items-start justify-between gap-3">
      <div class="flex min-w-0 items-center gap-2">
        <CheckCircle2Icon v-if="resolved" class="size-4 shrink-0 text-emerald-500" />
        <ShieldCheckIcon v-else class="size-4 shrink-0 text-amber-500" />
        <h3 class="truncate text-sm font-semibold text-foreground">
          {{ payload.title }}
        </h3>
      </div>

      <span
        class="shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium"
        :class="
          resolved
            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
            : 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
        "
      >
        {{ resolved ? '已办结' : '待人工确认' }}
      </span>
    </div>

    <p v-if="payload.description" class="mt-1.5 text-xs leading-relaxed text-muted-foreground">
      {{ payload.description }}
    </p>

    <!-- Frozen Resolved Banner -->
    <div
      v-if="resolved"
      class="mt-3 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300"
    >
      {{ resolvedSummary }}
    </div>

    <!-- Active Interactive Area -->
    <template v-else>
      <!-- Case 1: Choice Interrupt -->
      <div v-if="payload.kind === 'choice'" class="mt-3 flex flex-col gap-2">
        <button
          v-for="opt in payload.options"
          :key="opt.value"
          type="button"
          class="flex w-full cursor-pointer items-start justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors"
          :class="
            selectedChoices.includes(opt.value)
              ? 'border-primary bg-primary/5 text-foreground'
              : 'border-border bg-background text-muted-foreground hover:bg-accent/50'
          "
          @click="toggleChoice(opt.value)"
        >
          <div class="min-w-0 flex-1">
            <div class="font-medium text-foreground">
              {{ opt.label }}
            </div>
            <div v-if="opt.description" class="mt-0.5 text-muted-foreground">
              {{ opt.description }}
            </div>
          </div>
          <CheckIcon
            v-if="selectedChoices.includes(opt.value)"
            class="mt-0.5 size-4 shrink-0 text-primary"
          />
        </button>

        <input
          v-if="payload.allowCustomInput"
          v-model="customChoiceInput"
          type="text"
          placeholder="可选：填写补充说明"
          class="h-9 rounded-lg border border-input bg-background px-3 text-xs text-foreground focus:border-ring focus:outline-none"
        >

        <div class="mt-1 flex justify-end">
          <button
            type="button"
            :disabled="submitting || selectedChoices.length === 0"
            class="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            @click="submitChoice"
          >
            <LoaderCircleIcon v-if="submitting" class="size-3.5 animate-spin" />
            <span>确认选择</span>
          </button>
        </div>
      </div>

      <!-- Case 2: Tri-state Approval Form (Approve / Edit / Reject) -->
      <div v-else class="mt-3 flex flex-col gap-3">
        <!-- Tool Preview when kind === 'tool_approval' -->
        <div
          v-if="payload.kind === 'tool_approval'"
          class="rounded-lg border border-border bg-secondary/50 px-3 py-2 text-xs"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="font-mono font-medium text-foreground">{{ payload.toolName }}</span>
            <span class="text-muted-foreground">来源：{{ payload.source }}</span>
          </div>
        </div>

        <!-- Tri-state Mode Switcher -->
        <div class="inline-flex w-fit rounded-lg border border-border bg-secondary/60 p-0.5 text-xs">
          <button
            v-if="availableActions.includes('approve')"
            type="button"
            class="inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors"
            :class="
              activeTab === 'approve'
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            "
            @click="activeTab = 'approve'"
          >
            <CheckIcon class="size-3.5" />
            <span>原样批准</span>
          </button>

          <button
            v-if="availableActions.includes('edit')"
            type="button"
            class="inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors"
            :class="
              activeTab === 'edit'
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            "
            @click="activeTab = 'edit'"
          >
            <PencilIcon class="size-3.5" />
            <span>修改后批准</span>
          </button>

          <button
            v-if="availableActions.includes('reject')"
            type="button"
            class="inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors"
            :class="
              activeTab === 'reject'
                ? 'bg-background text-rose-600 shadow-xs dark:text-rose-400'
                : 'text-muted-foreground hover:text-foreground'
            "
            @click="activeTab = 'reject'"
          >
            <XIcon class="size-3.5" />
            <span>驳回重规划</span>
          </button>
        </div>

        <!-- Editable Fields for 'edit' mode -->
        <div v-if="activeTab === 'edit'" class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <template v-if="payload.kind === 'form'">
            <div v-for="field in payload.fields" :key="field.name" class="flex flex-col gap-1">
              <label class="text-xs font-medium text-muted-foreground">
                {{ field.label }}
                <span v-if="field.required" class="text-rose-500">*</span>
              </label>

              <select
                v-if="field.type === 'select'"
                v-model="editedFields[field.name]"
                class="h-9 rounded-lg border border-input bg-background px-2.5 text-xs text-foreground focus:border-ring focus:outline-none"
              >
                <option
                  v-for="opt in field.options ?? []"
                  :key="opt.value"
                  :value="opt.value"
                >
                  {{ opt.label }}
                </option>
              </select>

              <textarea
                v-else-if="field.type === 'textarea'"
                v-model="editedFields[field.name] as string"
                rows="2"
                class="rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs text-foreground focus:border-ring focus:outline-none"
              />

              <input
                v-else-if="field.type === 'number'"
                v-model.number="editedFields[field.name]"
                type="number"
                class="h-9 rounded-lg border border-input bg-background px-2.5 text-xs text-foreground focus:border-ring focus:outline-none"
              >

              <label
                v-else-if="field.type === 'boolean'"
                class="inline-flex h-9 items-center gap-2 text-xs text-foreground"
              >
                <input v-model="editedFields[field.name]" type="checkbox" class="size-4">
                <span>启用</span>
              </label>

              <input
                v-else
                v-model="editedFields[field.name] as string"
                type="text"
                class="h-9 rounded-lg border border-input bg-background px-2.5 text-xs text-foreground focus:border-ring focus:outline-none"
              >
            </div>
          </template>

          <template v-else>
            <div v-for="key in Object.keys(editedFields)" :key="key" class="flex flex-col gap-1">
              <label class="font-mono text-xs text-muted-foreground">{{ key }}</label>
              <input
                v-model="editedFields[key] as string"
                type="text"
                class="h-9 rounded-lg border border-input bg-background px-2.5 text-xs text-foreground focus:border-ring focus:outline-none"
              >
            </div>
          </template>
        </div>

        <!-- Comment or Reject Reason -->
        <div v-if="activeTab === 'reject'" class="flex flex-col gap-1">
          <label class="text-xs font-medium text-muted-foreground">驳回原因（必填）</label>
          <textarea
            v-model="rejectReason"
            rows="2"
            placeholder="请填写驳回意见，Agent 将据此重新规划方案…"
            class="rounded-lg border border-input bg-background px-3 py-2 text-xs text-foreground focus:border-ring focus:outline-none"
          />
        </div>

        <div v-else class="flex flex-col gap-1">
          <label class="text-xs font-medium text-muted-foreground">审批备注（可选）</label>
          <input
            v-model="comment"
            type="text"
            placeholder="补充审批意见…"
            class="h-9 rounded-lg border border-input bg-background px-3 text-xs text-foreground focus:border-ring focus:outline-none"
          >
        </div>

        <p
          v-if="errorMessage"
          class="rounded-lg border border-rose-500/25 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-600 dark:text-rose-400"
        >
          {{ errorMessage }}
        </p>

        <div class="flex justify-end">
          <button
            type="button"
            :disabled="submitting || (activeTab === 'reject' && !rejectReason.trim())"
            class="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-3.5 text-xs font-medium transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            :class="
              activeTab === 'reject'
                ? 'bg-rose-600 text-white'
                : 'bg-primary text-primary-foreground'
            "
            @click="submitDecision"
          >
            <LoaderCircleIcon v-if="submitting" class="size-3.5 animate-spin" />
            <span>
              {{
                activeTab === 'approve'
                  ? '确认批准'
                  : activeTab === 'edit'
                    ? '提交修改并批准'
                    : '确认驳回'
              }}
            </span>
          </button>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import type { InterruptPayload, InterruptResumeDecision } from '@everyone-agent/shared'
import type { UiActionEvent } from '@/types/agent-ui'
import {
  CheckCircle2Icon,
  CheckIcon,
  LoaderCircleIcon,
  PencilIcon,
  ShieldCheckIcon,
  XIcon,
} from '@lucide/vue'
import { computed, reactive, ref, watch } from 'vue'

const props = defineProps<{
  blockId: string
  conversationId: string
  interruptId: string
  payload: InterruptPayload
  submitting: boolean
  resolved: boolean
  resolvedDecision?: InterruptResumeDecision
  errorMessage?: string
}>()

const emit = defineEmits<{
  action: [event: UiActionEvent]
}>()

const activeTab = ref<'approve' | 'edit' | 'reject'>('approve')
const comment = ref('')
const rejectReason = ref('')
const selectedChoices = ref<string[]>([])
const customChoiceInput = ref('')
const editedFields = reactive<Record<string, unknown>>({})

function hydrateEditableDefaults() {
  for (const key of Object.keys(editedFields)) {
    delete editedFields[key]
  }

  if (props.payload.kind === 'form') {
    for (const field of props.payload.fields) {
      editedFields[field.name] = field.defaultValue ?? ''
    }
  }
  else if (props.payload.kind === 'tool_approval') {
    for (const [k, v] of Object.entries(props.payload.args)) {
      editedFields[k] = v
    }
  }
}

watch(() => props.payload, hydrateEditableDefaults, { immediate: true })

const availableActions = computed<Array<'approve' | 'edit' | 'reject'>>(() => {
  if (props.payload.kind === 'form') {
    return props.payload.actions.length > 0
      ? props.payload.actions
      : ['approve', 'edit', 'reject']
  }
  return ['approve', 'edit', 'reject']
})

const resolvedSummary = computed(() => {
  const decision = props.resolvedDecision
  if (!decision) {
    return '已办结'
  }
  switch (decision.action) {
    case 'approve':
      return '已原样批准并恢复执行'
    case 'edit':
      return '已修改参数并批准恢复执行'
    case 'reject':
      return `已驳回重规划：${decision.reason}`
    case 'select':
      return `已提交选项：${decision.values.join('、')}`
    default:
      return '已办结'
  }
})

function toggleChoice(value: string) {
  if (props.payload.kind !== 'choice' || props.resolved || props.submitting) {
    return
  }

  if (props.payload.selectionMode === 'single') {
    selectedChoices.value = [value]
    return
  }

  const idx = selectedChoices.value.indexOf(value)
  if (idx === -1) {
    selectedChoices.value.push(value)
  }
  else {
    selectedChoices.value.splice(idx, 1)
  }
}

function submitChoice() {
  if (props.submitting || props.resolved || selectedChoices.value.length === 0) {
    return
  }

  emit('action', {
    type: 'approval_submit',
    blockId: props.blockId,
    conversationId: props.conversationId,
    interruptId: props.interruptId,
    decision: {
      action: 'select',
      values: [...selectedChoices.value],
      ...(customChoiceInput.value.trim()
        ? {
            customInput: customChoiceInput.value.trim(),
          }
        : {}),
    },
  })
}

function submitDecision() {
  if (props.submitting || props.resolved) {
    return
  }

  let decision: InterruptResumeDecision

  if (activeTab.value === 'approve') {
    decision = {
      action: 'approve',
      ...(comment.value.trim()
        ? {
            comment: comment.value.trim(),
          }
        : {}),
    }
  }
  else if (activeTab.value === 'edit') {
    decision = {
      action: 'edit',
      editedData: { ...editedFields },
      ...(comment.value.trim()
        ? {
            comment: comment.value.trim(),
          }
        : {}),
    }
  }
  else {
    if (!rejectReason.value.trim()) {
      return
    }
    decision = {
      action: 'reject',
      reason: rejectReason.value.trim(),
    }
  }

  emit('action', {
    type: 'approval_submit',
    blockId: props.blockId,
    conversationId: props.conversationId,
    interruptId: props.interruptId,
    decision,
  })
}
</script>
