import type { ThemeMode } from '@/types/chat'
import { useDark, useToggle } from '@vueuse/core'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

/** 全局界面偏好状态：管理深浅色主题与侧边栏展开状态 */
export const useUiStore = defineStore(
  'ui',
  () => {
    const sidebarOpen = ref<boolean>(true)
    // 使用 VueUse 管理深色/浅色模式，自动同步 html.dark 并持久化
    const isDark = useDark({ storageKey: 'everyone-agent-theme' })
    const toggleTheme = useToggle(isDark)
    const theme = computed<ThemeMode>(() => (isDark.value ? 'dark' : 'light'))

    function toggleSidebar() {
      sidebarOpen.value = !sidebarOpen.value
    }

    function setSidebarOpen(open: boolean) {
      sidebarOpen.value = open
    }

    return {
      sidebarOpen,
      theme,
      toggleTheme,
      toggleSidebar,
      setSidebarOpen,
    }
  },
  {
    persist: {
      key: 'everyone-agent-ui',
      pick: ['sidebarOpen'],
    },
  },
)
