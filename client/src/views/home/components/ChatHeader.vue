<template>
  <header class="sticky top-0 z-10 flex h-14 shrink-0 items-center justify-between px-3 sm:px-4">
    <!-- Left Controls: Sidebar Expand + New Chat + Brand -->
    <div class="flex items-center gap-1">
      <!-- Mobile menu button OR Desktop collapsed sidebar button -->
      <Tooltip>
        <TooltipTrigger as-child>
          <button
            type="button"
            class="flex size-9 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            :class="uiStore.sidebarOpen ? 'md:hidden' : 'flex'"
            aria-label="展开侧边栏"
            @click="uiStore.toggleSidebar()"
          >
            <PanelLeftOpenIcon class="size-5" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom">
          打开侧边栏
        </TooltipContent>
      </Tooltip>

      <Tooltip v-if="!uiStore.sidebarOpen">
        <TooltipTrigger as-child>
          <button
            type="button"
            class="hidden size-9 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground md:flex"
            aria-label="新聊天"
            @click="chatStore.startNewChat()"
          >
            <SquarePenIcon class="size-5" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom">
          新聊天
        </TooltipContent>
      </Tooltip>

      <span class="px-2 text-base font-semibold tracking-tight text-foreground">
        EveryOneAgent
      </span>
    </div>

    <!-- Right Controls -->
    <div class="flex items-center gap-1.5">
      <Tooltip>
        <TooltipTrigger as-child>
          <button
            type="button"
            class="flex size-9 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            aria-label="切换深色/浅色主题"
            @click="uiStore.toggleTheme()"
          >
            <SunIcon v-if="uiStore.theme === 'dark'" class="size-5" />
            <MoonIcon v-else class="size-5" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom">
          {{ uiStore.theme === 'dark' ? '切换浅色模式' : '切换深色模式' }}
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

<script setup lang="ts">
import { MoonIcon, PanelLeftOpenIcon, SparklesIcon, SquarePenIcon, SunIcon } from '@lucide/vue'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useChatStore } from '@/stores/chat'
import { useUiStore } from '@/stores/ui'

const chatStore = useChatStore()
const uiStore = useUiStore()
</script>
