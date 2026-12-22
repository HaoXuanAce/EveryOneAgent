<template>
  <!-- Mobile Backdrop -->
  <Transition
    enter-active-class="transition-opacity duration-200"
    enter-from-class="opacity-0"
    leave-active-class="transition-opacity duration-200"
    leave-to-class="opacity-0"
  >
    <div
      v-if="uiStore.sidebarOpen"
      class="fixed inset-0 z-30 bg-black/40 md:hidden"
      @click="uiStore.setSidebarOpen(false)"
    />
  </Transition>

  <!-- Sidebar Container -->
  <aside
    class="fixed inset-y-0 left-0 z-40 flex h-full w-64 shrink-0 flex-col bg-sidebar text-sidebar-foreground transition-all duration-200 ease-out md:static"
    :class="
      uiStore.sidebarOpen
        ? 'translate-x-0 md:w-64'
        : '-translate-x-full md:w-0 md:translate-x-0 md:overflow-hidden'
    "
  >
    <div class="flex h-full w-64 flex-col">
      <!-- Top Brand & Collapse Row -->
      <div class="flex h-14 shrink-0 items-center justify-between px-3">
        <button
          type="button"
          class="flex size-9 cursor-pointer items-center justify-center rounded-lg text-foreground transition-colors hover:bg-sidebar-accent"
          aria-label="首页"
          @click="handleNewChat"
        >
          <!-- Minimalist OpenAI-inspired geometric swirl icon -->
          <svg
            viewBox="0 0 24 24"
            fill="none"
            class="size-6"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M12 3a4.5 4.5 0 0 1 4.1 2.65A4.5 4.5 0 0 1 19.5 13a4.5 4.5 0 0 1-3.4 4.35A4.5 4.5 0 0 1 7.9 18.35 4.5 4.5 0 0 1 4.5 11a4.5 4.5 0 0 1 3.4-4.35A4.5 4.5 0 0 1 12 3Z" />
            <circle cx="12" cy="12" r="2.2" />
          </svg>
        </button>

        <Tooltip>
          <TooltipTrigger as-child>
            <button
              type="button"
              class="flex size-9 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
              aria-label="收起侧边栏"
              @click="uiStore.toggleSidebar()"
            >
              <PanelLeftCloseIcon class="size-5" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="right">
            关闭侧边栏
          </TooltipContent>
        </Tooltip>
      </div>

      <!-- Primary Actions -->
      <div class="flex flex-col gap-0.5 px-2.5 pb-2">
        <button
          type="button"
          class="flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-sm text-sidebar-foreground transition-colors hover:bg-sidebar-accent"
          @click="handleNewChat"
        >
          <SquarePenIcon class="size-4 shrink-0 text-muted-foreground" />
          <span>新聊天</span>
        </button>

        <button
          type="button"
          class="flex h-9 w-full cursor-pointer items-center justify-between rounded-lg px-2.5 text-sm text-sidebar-foreground transition-colors hover:bg-sidebar-accent"
          @click="emit('openSearch')"
        >
          <span class="flex items-center gap-2.5">
            <SearchIcon class="size-4 shrink-0 text-muted-foreground" />
            <span>搜索聊天</span>
          </span>
          <kbd class="hidden rounded bg-black/5 px-1.5 py-0.5 text-xs text-muted-foreground sm:inline dark:bg-white/10">
            ⌘K
          </kbd>
        </button>
      </div>

      <!-- Conversation History List -->
      <div class="flex-1 overflow-y-auto px-2.5 py-2">
        <div v-if="groupedConversations.length === 0" class="px-2.5 py-6 text-center text-xs text-muted-foreground">
          暂无历史对话
        </div>

        <div v-for="group in groupedConversations" :key="group.label" class="mb-4">
          <div class="px-2.5 pb-1.5 text-xs font-medium text-muted-foreground/85">
            {{ group.label }}
          </div>

          <div class="flex flex-col gap-0.5">
            <div
              v-for="conv in group.items"
              :key="conv.id"
              class="group relative flex h-9 cursor-pointer items-center rounded-lg px-2.5 text-sm transition-colors"
              :class="
                chatStore.activeConversationId === conv.id
                  ? 'bg-sidebar-accent font-medium text-foreground'
                  : 'text-sidebar-foreground/90 hover:bg-sidebar-accent/70'
              "
              @click="handleSelect(conv.id)"
            >
              <!-- Inline Rename Input -->
              <input
                v-if="editingId === conv.id"
                ref="renameInputRef"
                v-model="editingTitle"
                type="text"
                class="w-full rounded bg-background px-1.5 py-0.5 text-sm text-foreground ring-1 ring-ring focus:outline-none"
                @click.stop
                @keydown.enter="commitRename"
                @keydown.esc="cancelRename"
                @blur="commitRename"
              >

              <!-- Conversation Title -->
              <template v-else>
                <LoaderCircleIcon
                  v-if="isConversationStreaming(conv.id)"
                  class="mr-1.5 size-3.5 shrink-0 animate-spin text-primary"
                />
                <span
                  v-else-if="hasUnreadCompletion(conv.id)"
                  class="mr-1.5 size-2 shrink-0 rounded-full bg-emerald-500"
                  title="后台回复已完成"
                />
                <span class="flex-1 truncate pr-6">{{ conv.title }}</span>

                <!-- Hover Actions Dropdown -->
                <DropdownMenu>
                  <DropdownMenuTrigger as-child>
                    <button
                      type="button"
                      class="absolute right-1.5 flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:text-foreground data-[state=open]:opacity-100"
                      :class="chatStore.activeConversationId === conv.id ? 'opacity-100' : ''"
                      aria-label="更多操作"
                      @click.stop
                    >
                      <EllipsisIcon class="size-4" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" side="right" class="w-40 rounded-xl p-1">
                    <DropdownMenuItem
                      class="cursor-pointer gap-2 rounded-lg text-sm"
                      @click.stop="startRename(conv)"
                    >
                      <PencilIcon class="size-3.5" />
                      <span>重命名</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      class="cursor-pointer gap-2 rounded-lg text-sm"
                      @click.stop="chatStore.togglePinConversation(conv.id)"
                    >
                      <PinOffIcon v-if="conv.pinned" class="size-3.5" />
                      <PinIcon v-else class="size-3.5" />
                      <span>{{ conv.pinned ? '取消置顶' : '置顶对话' }}</span>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator class="my-1" />
                    <DropdownMenuItem
                      class="cursor-pointer gap-2 rounded-lg text-sm text-destructive focus:text-destructive"
                      @click.stop="handleDelete(conv.id)"
                    >
                      <Trash2Icon class="size-3.5" />
                      <span>删除</span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </template>
            </div>
          </div>
        </div>
      </div>

      <!-- Bottom User Profile & Logout -->
      <div class="shrink-0 border-t border-sidebar-border/80 p-2.5">
        <div
          class="flex items-center gap-2.5 rounded-xl px-2 py-2 transition-colors hover:bg-sidebar-accent"
        >
          <Avatar class="size-8 shrink-0">
            <AvatarFallback class="bg-primary text-xs font-semibold text-primary-foreground">
              {{ userInitials }}
            </AvatarFallback>
          </Avatar>
          <div class="flex min-w-0 flex-1 flex-col">
            <div class="flex items-center gap-1.5">
              <span class="truncate text-sm leading-tight font-medium">
                {{ authStore.user?.displayName || 'EveryOneAgent' }}
              </span>
              <span
                v-if="authStore.user?.role"
                class="shrink-0 rounded bg-secondary px-1.5 py-0.5 text-xs font-medium text-muted-foreground uppercase"
              >
                {{ authStore.user.role }}
              </span>
            </div>
            <span class="truncate text-xs text-muted-foreground">
              {{ authStore.user?.email || 'Enterprise Workspace' }}
            </span>
          </div>
          <Tooltip>
            <TooltipTrigger as-child>
              <button
                type="button"
                class="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                aria-label="退出登录"
                @click="handleLogout"
              >
                <LogOutIcon class="size-4" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="right">
              退出登录
            </TooltipContent>
          </Tooltip>
        </div>
      </div>
    </div>
  </aside>
</template>

<script setup lang="ts">
import type { ChatConversation } from '@/types/chat'
import {
  EllipsisIcon,
  LoaderCircleIcon,
  LogOutIcon,
  PanelLeftCloseIcon,
  PencilIcon,
  PinIcon,
  PinOffIcon,
  SearchIcon,
  SquarePenIcon,
  Trash2Icon,
} from '@lucide/vue'
import { breakpointsTailwind, useBreakpoints } from '@vueuse/core'
import { computed, nextTick, ref } from 'vue'
import { useRouter } from 'vue-router'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useChatStream } from '@/hooks/useChatStream'
import { useAuthStore } from '@/stores/auth'
import { useChatStore } from '@/stores/chat'
import { useUiStore } from '@/stores/ui'

const emit = defineEmits<{
  openSearch: []
}>()

const router = useRouter()
const authStore = useAuthStore()
const chatStore = useChatStore()
const uiStore = useUiStore()
const {
  isConversationStreaming,
  hasUnreadCompletion,
  selectAndResumeConversation,
  stopGeneration,
  stopAllGenerations,
} = useChatStream()
const isMobile = useBreakpoints(breakpointsTailwind).smaller('md')

const userInitials = computed(() => {
  const name = authStore.user?.displayName || authStore.user?.email || 'EO'
  return name.slice(0, 2).toUpperCase()
})

async function handleLogout() {
  stopAllGenerations()
  chatStore.resetWorkspace()
  await authStore.logout()
  await router.replace('/login')
}

function handleDelete(id: string) {
  stopGeneration(id)
  void chatStore.deleteConversation(id)
}

const editingId = ref<string | null>(null)
const editingTitle = ref('')
const renameInputRef = ref<HTMLInputElement | null>(null)

interface ConversationGroup {
  label: string
  items: ChatConversation[]
}

const groupedConversations = computed<ConversationGroup[]>(() => {
  const pinned: ChatConversation[] = []
  const today: ChatConversation[] = []
  const yesterday: ChatConversation[] = []
  const last7Days: ChatConversation[] = []
  const earlier: ChatConversation[] = []

  const now = new Date()
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000
  const startOf7Days = startOfToday - 7 * 24 * 60 * 60 * 1000

  for (const conv of chatStore.sortedConversations) {
    if (conv.pinned) {
      pinned.push(conv)
    }
    else if (conv.updatedAt >= startOfToday) {
      today.push(conv)
    }
    else if (conv.updatedAt >= startOfYesterday) {
      yesterday.push(conv)
    }
    else if (conv.updatedAt >= startOf7Days) {
      last7Days.push(conv)
    }
    else {
      earlier.push(conv)
    }
  }

  const groups: ConversationGroup[] = []
  if (pinned.length > 0) {
    groups.push({ label: '置顶', items: pinned })
  }
  if (today.length > 0) {
    groups.push({ label: '今天', items: today })
  }
  if (yesterday.length > 0) {
    groups.push({ label: '昨天', items: yesterday })
  }
  if (last7Days.length > 0) {
    groups.push({ label: '过去 7 天', items: last7Days })
  }
  if (earlier.length > 0) {
    groups.push({ label: '更早', items: earlier })
  }
  return groups
})

function startRename(conv: ChatConversation) {
  editingId.value = conv.id
  editingTitle.value = conv.title
  nextTick(() => {
    renameInputRef.value?.focus()
    renameInputRef.value?.select()
  })
}

function commitRename() {
  if (editingId.value) {
    chatStore.renameConversation(editingId.value, editingTitle.value)
  }
  editingId.value = null
}

function cancelRename() {
  editingId.value = null
}

function handleSelect(id: string) {
  if (editingId.value === id) {
    return
  }
  void selectAndResumeConversation(id)
  if (isMobile.value) {
    uiStore.setSidebarOpen(false)
  }
}

function handleNewChat() {
  chatStore.startNewChat()
  if (isMobile.value) {
    uiStore.setSidebarOpen(false)
  }
}
</script>
