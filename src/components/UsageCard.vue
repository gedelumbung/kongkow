<script setup>
import { ref, computed, onMounted } from 'vue'

/** Perkiraan pemakaian kuota LiveKit bulan ini (dari /api/usage). Disembunyikan kalau gagal dimuat. */
const usage = ref(null)

onMounted(async () => {
  try {
    const res = await fetch('/api/usage')
    if (res.ok) usage.value = await res.json()
  } catch {
    // diam saja: kartu ini hanya informasi tambahan
  }
})

const fmt = (n) => Number(n).toLocaleString('en-US')
const pct = computed(() => {
  const u = usage.value
  if (!u?.limit_minutes) return null
  return Math.min(100, (u.used_minutes / u.limit_minutes) * 100)
})
const barClass = computed(() => (pct.value >= 90 ? 'bg-red-500' : pct.value >= 70 ? 'bg-amber-500' : 'bg-brand-500'))
const resets = computed(() =>
  usage.value ? new Date(usage.value.period_end).toLocaleDateString('en-US', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '',
)
const sourceLabel = computed(
  () =>
    ({
      'livekit-analytics': 'LiveKit Analytics API',
      mixed: 'LiveKit Analytics API + KongKow join log',
      'kongkow-log': 'KongKow join log',
    })[usage.value?.source] || '',
)
</script>

<template>
  <div v-if="usage" class="mt-6 max-w-md rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200">
    <div class="flex items-baseline justify-between gap-3">
      <p class="text-sm font-medium text-slate-700">Video minutes this month</p>
      <p class="text-xs text-slate-500">Resets {{ resets }}</p>
    </div>
    <p class="mt-1 text-sm text-slate-600">
      <b class="text-lg font-semibold text-slate-900">~{{ fmt(usage.used_minutes) }}</b>
      <template v-if="usage.limit_minutes"> of {{ fmt(usage.limit_minutes) }} min used</template>
      <template v-else> min used</template>
    </p>
    <template v-if="pct !== null">
      <div class="mt-2 h-2 overflow-hidden rounded-full bg-slate-200" role="progressbar" :aria-valuenow="Math.round(pct)" aria-valuemin="0" aria-valuemax="100">
        <div class="h-full rounded-full transition-all" :class="barClass" :style="{ width: `${pct}%` }" />
      </div>
      <p class="mt-1.5 text-xs" :class="pct >= 90 ? 'font-medium text-red-600' : 'text-slate-500'">
        ~{{ fmt(usage.remaining_minutes) }} min left
      </p>
    </template>
    <p class="mt-2 text-[11px] text-slate-400" :title="`Source: ${sourceLabel}`">Estimate (participant-minutes), updated every 5 min.</p>
  </div>
</template>
