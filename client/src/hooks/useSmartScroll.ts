import type { Ref } from 'vue'
import { onBeforeUnmount, onMounted, ref } from 'vue'

export function useSmartScroll(containerRef: Ref<HTMLElement | null>, bottomThresholdPx = 48) {
  const isAutoScrollEnabled = ref(true)
  const showScrollToBottomBtn = ref(false)
  let isProgrammaticScroll = false
  let rafId: number | null = null
  let lastScrollTop = 0
  function getDistanceToBottom(el: HTMLElement): number {
    return el.scrollHeight - el.scrollTop - el.clientHeight
  }
  function handleScroll() {
    const el = containerRef.value
    if (!el) {
      return
    }
    const currentTop = el.scrollTop
    const distance = getDistanceToBottom(el)
    if (isProgrammaticScroll) {
      lastScrollTop = currentTop
      return
    }
    if (currentTop < lastScrollTop && distance > bottomThresholdPx) {
      isAutoScrollEnabled.value = false
      showScrollToBottomBtn.value = true
    }
    else if (distance <= bottomThresholdPx) {
      isAutoScrollEnabled.value = true
      showScrollToBottomBtn.value = false
    }
    else if (!isAutoScrollEnabled.value) {
      showScrollToBottomBtn.value = true
    }
    lastScrollTop = currentTop
  }
  function scrollToBottomIfPinned() {
    if (!isAutoScrollEnabled.value) {
      return
    }
    if (rafId !== null) {
      return
    }
    rafId = requestAnimationFrame(() => {
      rafId = null
      const el = containerRef.value
      if (!el || !isAutoScrollEnabled.value) {
        return
      }
      isProgrammaticScroll = true
      el.scrollTop = el.scrollHeight
      lastScrollTop = el.scrollTop
      requestAnimationFrame(() => {
        isProgrammaticScroll = false
      })
    })
  }
  function jumpToBottom() {
    const el = containerRef.value
    if (!el) {
      return
    }
    isAutoScrollEnabled.value = true
    showScrollToBottomBtn.value = false
    isProgrammaticScroll = true
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
    setTimeout(() => {
      isProgrammaticScroll = false
      if (containerRef.value) {
        lastScrollTop = containerRef.value.scrollTop
      }
    }, 300)
  }
  onMounted(() => {
    containerRef.value?.addEventListener('scroll', handleScroll, { passive: true })
  })
  onBeforeUnmount(() => {
    containerRef.value?.removeEventListener('scroll', handleScroll)
    if (rafId !== null) {
      cancelAnimationFrame(rafId)
    }
  })
  return {
    isAutoScrollEnabled,
    showScrollToBottomBtn,
    scrollToBottomIfPinned,
    jumpToBottom,
  }
}
