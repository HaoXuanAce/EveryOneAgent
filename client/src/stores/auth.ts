import type {
  AuthTokens,
  Login,
  Register,
  UserProfile,
  UserRole,
} from '@everyone-agent/shared'
import { UserRoleEnum } from '@everyone-agent/shared'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { getMeApi, loginApi, logoutApi, refreshTokenApi, registerApi } from '@/api/auth'

export const useAuthStore = defineStore(
  'auth',
  () => {
    const accessToken = ref<string | null>(null)
    const refreshToken = ref<string | null>(null)
    const user = ref<UserProfile | null>(null)

    // Deduplicate concurrent silent token refresh requests
    let refreshInFlight: Promise<boolean> | null = null

    const isAuthenticated = computed(
      () => Boolean(accessToken.value && refreshToken.value),
    )

    function setSession(data: AuthTokens) {
      accessToken.value = data.accessToken
      refreshToken.value = data.refreshToken
      user.value = data.user
    }

    function clearAuth() {
      accessToken.value = null
      refreshToken.value = null
      user.value = null
    }

    function hasRole(...roles: UserRole[]): boolean {
      if (!user.value) {
        return false
      }
      if (user.value.role === UserRoleEnum.ADMIN) {
        return true
      }
      return roles.includes(user.value.role)
    }

    async function login(dto: Login): Promise<void> {
      const data = await loginApi(dto)
      setSession(data)
    }

    async function register(dto: Register): Promise<void> {
      const data = await registerApi(dto)
      setSession(data)
    }

    async function refreshTokens(): Promise<boolean> {
      if (!refreshToken.value) {
        clearAuth()
        return false
      }

      if (refreshInFlight) {
        return refreshInFlight
      }

      refreshInFlight = (async () => {
        try {
          const data = await refreshTokenApi({ refreshToken: refreshToken.value! })
          setSession(data)
          return true
        }
        catch {
          clearAuth()
          return false
        }
        finally {
          refreshInFlight = null
        }
      })()

      return refreshInFlight
    }

    async function fetchMe(): Promise<UserProfile | null> {
      if (!accessToken.value) {
        return null
      }
      try {
        const profile = await getMeApi()
        user.value = profile
        return profile
      }
      catch {
        return null
      }
    }

    async function logout(): Promise<void> {
      const currentRefresh = refreshToken.value
      try {
        if (accessToken.value) {
          await logoutApi({ refreshToken: currentRefresh })
        }
      }
      catch {
        // Always clear local session even if server call fails
      }
      finally {
        clearAuth()
      }
    }

    return {
      accessToken,
      refreshToken,
      user,
      isAuthenticated,
      hasRole,
      setSession,
      clearAuth,
      login,
      register,
      refreshTokens,
      fetchMe,
      logout,
    }
  },
  {
    persist: {
      key: 'everyone-agent-auth',
      pick: ['accessToken', 'refreshToken', 'user'],
    },
  },
)
