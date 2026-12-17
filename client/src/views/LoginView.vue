<script setup lang="ts">
import { LoginDtoSchema, RegisterDtoSchema } from '@everyone-agent/shared'
import { LoaderCircleIcon, MoonIcon, SunIcon } from '@lucide/vue'
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useChatStore } from '@/stores/chat'

const router = useRouter()
const authStore = useAuthStore()
const chatStore = useChatStore()

const mode = ref<'login' | 'register'>('login')
const email = ref('')
const password = ref('')
const displayName = ref('')
const errorMessage = ref('')
const submitting = ref(false)

function switchMode(next: 'login' | 'register') {
  mode.value = next
  errorMessage.value = ''
}

async function handleSubmit() {
  errorMessage.value = ''

  if (mode.value === 'login') {
    const parsed = LoginDtoSchema.safeParse({
      email: email.value,
      password: password.value,
    })
    if (!parsed.success) {
      errorMessage.value = parsed.error.issues[0]?.message ?? '请检查输入'
      return
    }

    submitting.value = true
    try {
      await authStore.login(parsed.data)
      await router.replace('/')
    }
    catch (err) {
      errorMessage.value
        = err instanceof Error
          ? err.message
          : '登录失败，请稍后重试'
    }
    finally {
      submitting.value = false
    }
  }
  else {
    const parsed = RegisterDtoSchema.safeParse({
      email: email.value,
      password: password.value,
      displayName: displayName.value,
    })
    if (!parsed.success) {
      errorMessage.value = parsed.error.issues[0]?.message ?? '请检查输入'
      return
    }

    submitting.value = true
    try {
      await authStore.register(parsed.data)
      await router.replace('/')
    }
    catch (err) {
      errorMessage.value
        = err instanceof Error
          ? err.message
          : '注册失败，请稍后重试'
    }
    finally {
      submitting.value = false
    }
  }
}

onMounted(() => {
  chatStore.applyTheme(chatStore.theme)
})
</script>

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

      <!-- Auth Form -->
      <form class="flex flex-col gap-3.5" @submit.prevent="handleSubmit">
        <div v-if="mode === 'register'" class="flex flex-col gap-1.5">
          <label for="displayName" class="text-xs font-medium text-muted-foreground">
            昵称
          </label>
          <input
            id="displayName"
            v-model="displayName"
            type="text"
            autocomplete="name"
            placeholder="你的名称"
            class="h-11 rounded-xl border border-input bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground/70 focus:border-ring focus:outline-none"
          >
        </div>

        <div class="flex flex-col gap-1.5">
          <label for="email" class="text-xs font-medium text-muted-foreground">
            邮箱地址
          </label>
          <input
            id="email"
            v-model="email"
            type="email"
            autocomplete="email"
            placeholder="name@company.com"
            class="h-11 rounded-xl border border-input bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground/70 focus:border-ring focus:outline-none"
          >
        </div>

        <div class="flex flex-col gap-1.5">
          <label for="password" class="text-xs font-medium text-muted-foreground">
            密码
          </label>
          <input
            id="password"
            v-model="password"
            type="password"
            :autocomplete="mode === 'login' ? 'current-password' : 'new-password'"
            :placeholder="mode === 'login' ? '请输入密码' : '至少 8 位密码'"
            class="h-11 rounded-xl border border-input bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground/70 focus:border-ring focus:outline-none"
          >
        </div>

        <p
          v-if="errorMessage"
          class="rounded-xl border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive"
        >
          {{ errorMessage }}
        </p>

        <button
          type="submit"
          :disabled="submitting"
          class="mt-1 flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-primary text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <LoaderCircleIcon v-if="submitting" class="size-4 animate-spin" />
          <span>{{ mode === 'login' ? '继续登录' : '注册并进入' }}</span>
        </button>
      </form>

      <!-- Switch Login / Register -->
      <div class="mt-6 text-center text-sm text-muted-foreground">
        <template v-if="mode === 'login'">
          还没有账号？
          <button
            type="button"
            class="cursor-pointer font-medium text-foreground underline underline-offset-4"
            @click="switchMode('register')"
          >
            立即注册
          </button>
        </template>
        <template v-else>
          已有账号？
          <button
            type="button"
            class="cursor-pointer font-medium text-foreground underline underline-offset-4"
            @click="switchMode('login')"
          >
            去登录
          </button>
        </template>
      </div>
    </div>
  </div>
</template>
