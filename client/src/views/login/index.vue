<template>
  <div
    class="relative flex min-h-screen w-full flex-col items-center justify-center bg-background px-4 text-foreground"
  >
    <!-- Theme Toggle -->
    <button
      type="button"
      class="absolute top-4 right-4 flex size-9 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      aria-label="切换主题"
      @click="chatStore.toggleTheme()"
    >
      <SunIcon v-if="chatStore.theme === 'dark'" class="size-[18px]" />
      <MoonIcon v-else class="size-[18px]" />
    </button>

    <div class="w-full max-w-[380px]">
      <!-- Brand Mark -->
      <div class="mb-8 flex flex-col items-center text-center">
        <div
          class="mb-4 flex size-12 items-center justify-center rounded-2xl border border-border bg-secondary/60 text-foreground"
        >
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
        </div>
        <h1 class="text-2xl font-semibold tracking-tight">
          {{ mode === 'login' ? '欢迎回来' : '创建你的账号' }}
        </h1>
        <p class="mt-1.5 text-sm text-muted-foreground">
          EveryOneAgent 企业级 AI Agent 工作台
        </p>
      </div>

      <AuthForm v-model:mode="mode" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { MoonIcon, SunIcon } from '@lucide/vue'
import { onMounted, ref } from 'vue'
import { useChatStore } from '@/stores/chat'
import AuthForm from './components/AuthForm.vue'

const chatStore = useChatStore()
const mode = ref<'login' | 'register'>('login')

onMounted(() => {
  chatStore.applyTheme(chatStore.theme)
})
</script>
