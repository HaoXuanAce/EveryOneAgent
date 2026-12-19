<template>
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
        placeholder="请输入密码"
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
</template>

<script setup lang="ts">
import { LoginSchema, RegisterSchema } from '@everyone-agent/shared'
import { LoaderCircleIcon } from '@lucide/vue'
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

const mode = defineModel<'login' | 'register'>('mode', { required: true })

const router = useRouter()
const authStore = useAuthStore()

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
    const parsed = LoginSchema.safeParse({
      email: email.value,
      password: password.value,
    })
    if (!parsed.success) {
      errorMessage.value = parsed.error.issues[0]!.message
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
    const parsed = RegisterSchema.safeParse({
      email: email.value,
      password: password.value,
      displayName: displayName.value,
    })
    if (!parsed.success) {
      errorMessage.value = parsed.error.issues[0]!.message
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
</script>
