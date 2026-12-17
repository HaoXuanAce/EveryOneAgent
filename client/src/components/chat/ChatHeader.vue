<script setup lang="ts">
import {
  CheckIcon,
  ChevronDownIcon,
  MoonIcon,
  PanelLeftOpenIcon,
  SparklesIcon,
  SquarePenIcon,
  SunIcon,
} from '@lucide/vue'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { AVAILABLE_MODELS, useChatStore } from '@/stores/chat'

const chatStore = useChatStore()
</script>

<template>
  <header class="sticky top-0 z-10 flex h-14 shrink-0 items-center justify-between px-3 sm:px-4">
    <!-- Left Controls: Sidebar Expand + New Chat + Model Selector -->
    <div class="flex items-center gap-1">
      <!-- Mobile menu button OR Desktop collapsed sidebar button -->
      <Tooltip>
        <TooltipTrigger as-child>
          <button
            type="button"
            class="flex size-9 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            :class="chatStore.sidebarOpen ? 'md:hidden' : 'flex'"
            aria-label="展开侧边栏"
            @click="chatStore.toggleSidebar()"
          >
            <PanelLeftOpenIcon class="size-[19px]" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom">
          打开侧边栏
        </TooltipContent>
      </Tooltip>

      <Tooltip v-if="!chatStore.sidebarOpen">
        <TooltipTrigger as-child>
          <button
            type="button"
            class="hidden size-9 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground md:flex"
            aria-label="新聊天"
            @click="chatStore.startNewChat()"
          >
            <SquarePenIcon class="size-[18px]" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom">
          新聊天
        </TooltipContent>
      </Tooltip>

      <!-- ChatGPT Model Switcher -->
      <DropdownMenu>
        <DropdownMenuTrigger as-child>
          <button
            type="button"
            class="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl px-2.5 text-[16px] font-semibold tracking-[-0.01em] text-foreground transition-colors hover:bg-accent focus:outline-none"
          >
            <span>{{ chatStore.currentModel.name }}</span>
            <ChevronDownIcon class="size-4 text-muted-foreground" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" class="w-[290px] rounded-2xl p-1.5">
          <DropdownMenuLabel class="px-2.5 py-1.5 text-xs font-medium text-muted-foreground">
            选择模型
          </DropdownMenuLabel>
          <DropdownMenuSeparator class="my-1" />
          <DropdownMenuItem
            v-for="model in AVAILABLE_MODELS"
            :key="model.id"
            class="flex cursor-pointer items-start justify-between gap-3 rounded-xl px-2.5 py-2.5"
            @click="chatStore.setModel(model.id)"
          >
            <div class="flex flex-col gap-0.5">
              <div class="flex items-center gap-1.5">
                <span class="text-sm font-medium text-foreground">{{ model.name }}</span>
                <span
                  v-if="model.badge"
                  class="rounded-full bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground"
                >
                  {{ model.badge }}
                </span>
              </div>
              <span class="text-xs leading-snug text-muted-foreground">
                {{ model.description }}
              </span>
            </div>
            <CheckIcon
              v-if="chatStore.currentModel.id === model.id"
              class="mt-0.5 size-4 shrink-0 text-foreground"
            />
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>

    <!-- Right Controls -->
    <div class="flex items-center gap-1.5">
      <Tooltip>
        <TooltipTrigger as-child>
          <button
            type="button"
            class="flex size-9 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            aria-label="切换深色/浅色主题"
            @click="chatStore.toggleTheme()"
          >
            <SunIcon v-if="chatStore.theme === 'dark'" class="size-[18px]" />
            <MoonIcon v-else class="size-[18px]" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom">
          {{ chatStore.theme === 'dark' ? '切换浅色模式' : '切换深色模式' }}
        </TooltipContent>
      </Tooltip>

      <Avatar class="size-8 cursor-pointer border border-border">
        <AvatarFallback class="bg-secondary text-xs font-semibold text-foreground">
          <SparklesIcon class="size-3.5" />
        </AvatarFallback>
      </Avatar>
    </div>
  </header>
</template>
