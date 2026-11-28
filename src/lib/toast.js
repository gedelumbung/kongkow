import { ref } from 'vue'

export const toasts = ref([])
let seq = 0

export function toast(message, { type = 'info', timeout = 4000 } = {}) {
  const id = ++seq
  toasts.value.push({ id, message, type })
  if (timeout) setTimeout(() => dismissToast(id), timeout)
  return id
}

export function dismissToast(id) {
  toasts.value = toasts.value.filter((t) => t.id !== id)
}
