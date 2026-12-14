<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue'

/** Config LiveKit yang sedang aktif dan apakah kuotanya masih ada (dari /api/livekit-status). Disembunyikan kalau gagal dimuat. */
const status = ref(null)

async function load() {
  try {
    const res = await fetch('/api/livekit-status', { cache: 'no-store' })
    if (res.ok) status.value = await res.json()
  } catch {
    // diam saja: kartu ini hanya informasi tambahan
  }
}
// Muat ulang saat tab kembali dilihat, mis. setelah switch config di /admin
const onVisible = () => document.visibilityState === 'visible' && load()

onMounted(() => {
  load()
  document.addEventListener('visibilitychange', onVisible)
})
onBeforeUnmount(() => document.removeEventListener('visibilitychange', onVisible))

const BADGE = {
  available: { text: 'Quota available', class: 'bg-emerald-50 text-emerald-700 ring-emerald-200', dot: 'bg-emerald-500' },
  exhausted: { text: 'Quota used up', class: 'bg-red-50 text-red-700 ring-red-200', dot: 'bg-red-500' },
  unknown: { text: 'Status unknown', class: 'bg-slate-100 text-slate-600 ring-slate-200', dot: 'bg-slate-400' },
}
</script>

<template>
  <div v-if="status" class="mt-6 max-w-md rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200">
    <div class="flex items-center justify-between gap-3">
      <p class="text-sm font-medium text-slate-700">Video server</p>
      <span class="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1" :class="BADGE[status.quota].class">
        <span class="h-1.5 w-1.5 rounded-full" :class="BADGE[status.quota].dot" />
        {{ BADGE[status.quota].text }}
      </span>
    </div>
    <dl class="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
      <dt class="text-slate-500">Config</dt>
      <dd class="font-medium text-slate-800">{{ status.label }}</dd>
      <dt class="text-slate-500">Key</dt>
      <dd class="font-mono text-slate-800">{{ status.api_key }}</dd>
      <dt class="text-slate-500">URL</dt>
      <dd class="truncate text-slate-800" :title="status.host">{{ status.host }}</dd>
    </dl>
  </div>
</template>
