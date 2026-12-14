<script setup>
import { ref, onMounted } from 'vue'
import { api } from '../lib/rooms'
import { toast } from '../lib/toast'
import Spinner from '../components/Spinner.vue'

/** Pilih project LiveKit yang dipakai untuk sesi baru. Dilindungi ADMIN_PASSWORD (lihat netlify/functions/admin.js). */
const STORAGE_KEY = 'kongkow-admin-password'

const password = ref(sessionStorage.getItem(STORAGE_KEY) || '')
const data = ref(null)
const loading = ref(false)
const switching = ref(null)

async function call(action, extra = {}) {
  return api('admin', { password: password.value, action, ...extra })
}

async function load() {
  if (!password.value || loading.value) return
  loading.value = true
  try {
    data.value = await call('status')
    sessionStorage.setItem(STORAGE_KEY, password.value)
  } catch (e) {
    if (e.status === 401) logout()
    toast(e.message, { type: 'error' })
  } finally {
    loading.value = false
  }
}

async function activate(cfg) {
  const current = data.value.configs.find((c) => c.active)
  const live = current?.health?.live_rooms || 0
  const used = cfg.quota === 'exhausted' ? `\n\nWarning: ${label(cfg)} looks out of quota.` : ''
  const warn = live
    ? `\n\n${live} room(s) are live on the current config. They stay there until they end; only new calls use ${label(cfg)}.`
    : ''
  if (!confirm(`Use ${label(cfg)} (${cfg.host}) for new calls? The other configs will be disabled.${used}${warn}`)) return
  switching.value = cfg.id
  try {
    data.value = await call('activate', { id: cfg.id })
    toast(`${label(cfg)} is now active`, { type: 'success' })
  } catch (e) {
    toast(e.message, { type: 'error' })
  } finally {
    switching.value = null
  }
}

function logout() {
  sessionStorage.removeItem(STORAGE_KEY)
  password.value = ''
  data.value = null
}

const QUOTA = {
  exhausted: { text: 'Quota used up', class: 'bg-red-100 text-red-800' },
  low: { text: 'Almost used up', class: 'bg-amber-100 text-amber-800' },
  ok: { text: 'Has quota', class: 'bg-emerald-100 text-emerald-800' },
}
const label = (cfg) => (cfg.id === 0 ? 'Default config' : `Config #${cfg.id}`)
const envName = (cfg, base) => `${base}${cfg.env_suffix}`
const fmt = (n) => Number(n).toLocaleString('en-US')
const pct = (u) => (u?.limit_minutes ? Math.min(100, (u.used_minutes / u.limit_minutes) * 100) : null)
const barClass = (p) => (p >= 90 ? 'bg-red-500' : p >= 70 ? 'bg-amber-500' : 'bg-brand-500')
const resets = (u) => new Date(u.period_end).toLocaleDateString('en-US', { day: 'numeric', month: 'short', timeZone: 'UTC' })

onMounted(load)
</script>

<template>
  <main class="mx-auto min-h-screen max-w-3xl px-4 py-10 sm:px-6">
    <header class="flex items-center justify-between gap-4">
      <div>
        <RouterLink to="/" class="text-sm text-slate-500 hover:text-slate-700">← KongKow</RouterLink>
        <h1 class="mt-1 text-2xl font-semibold text-slate-900">LiveKit configs</h1>
        <p class="mt-1 text-sm text-slate-600">Only one config is active. New calls use it; calls already running stay where they are.</p>
      </div>
      <div v-if="data" class="flex shrink-0 gap-2">
        <button class="rounded-lg px-3 py-1.5 text-sm text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-50" :disabled="loading" @click="load">
          <span class="inline-flex items-center gap-1.5"><Spinner v-if="loading" :size="14" />Refresh</span>
        </button>
        <button class="rounded-lg px-3 py-1.5 text-sm text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50" @click="logout">Log out</button>
      </div>
    </header>

    <form v-if="!data" class="mt-8 max-w-sm rounded-xl bg-white p-5 ring-1 ring-slate-200" @submit.prevent="load">
      <label for="admin-password" class="block text-sm font-medium text-slate-700">Admin password</label>
      <input
        id="admin-password"
        v-model="password"
        type="password"
        autocomplete="current-password"
        class="mt-1.5 w-full rounded-lg border-0 px-3 py-2 text-slate-900 ring-1 ring-slate-300 focus:ring-2 focus:ring-brand-500 focus:outline-none"
        required
      />
      <button
        type="submit"
        class="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 py-2 font-medium text-white hover:bg-brand-700 disabled:opacity-60"
        :disabled="loading || !password"
      >
        <Spinner v-if="loading" :size="16" />Sign in
      </button>
      <p class="mt-3 text-xs text-slate-500">Set by <code>ADMIN_PASSWORD</code> in Netlify.</p>
    </form>

    <template v-else>
      <p v-if="!data.configs.length" class="mt-8 rounded-xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200">
        No LiveKit config found. Add <code>LIVEKIT_URL_1</code>, <code>LIVEKIT_API_KEY_1</code> and <code>LIVEKIT_API_SECRET_1</code> (and _2, _3, …) in Netlify, then redeploy.
      </p>

      <ul class="mt-8 space-y-4">
        <li
          v-for="cfg in data.configs"
          :key="cfg.id"
          class="rounded-xl bg-white p-5 ring-1"
          :class="cfg.active ? 'ring-2 ring-brand-500' : 'ring-slate-200'"
        >
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div class="min-w-0">
              <div class="flex items-center gap-2">
                <h2 class="font-semibold text-slate-900">{{ label(cfg) }}</h2>
                <span v-if="cfg.active" class="rounded-full bg-brand-100 px-2 py-0.5 text-xs font-medium text-brand-800">Active</span>
                <span v-else class="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">Disabled</span>
                <span v-if="QUOTA[cfg.quota]" class="rounded-full px-2 py-0.5 text-xs font-medium" :class="QUOTA[cfg.quota].class">
                  {{ QUOTA[cfg.quota].text }}
                </span>
              </div>
              <p class="mt-0.5 truncate text-sm text-slate-600">{{ cfg.host || '—' }}</p>
            </div>
            <button
              v-if="!cfg.active"
              class="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
              :disabled="!cfg.complete || switching !== null"
              @click="activate(cfg)"
            >
              <Spinner v-if="switching === cfg.id" :size="14" />Activate
            </button>
          </div>

          <dl class="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt class="text-slate-500">API key</dt>
            <dd class="font-mono text-slate-800">{{ cfg.api_key || '—' }} <span class="font-sans text-xs text-slate-400">{{ envName(cfg, 'LIVEKIT_API_KEY') }}</span></dd>
            <dt class="text-slate-500">Secret</dt>
            <dd :class="cfg.has_secret ? 'text-slate-800' : 'text-red-600'">{{ cfg.has_secret ? 'Set' : `Missing ${envName(cfg, 'LIVEKIT_API_SECRET')}` }}</dd>
            <dt class="text-slate-500">Status</dt>
            <dd>
              <span v-if="cfg.health.ok" class="text-emerald-700">
                Connected · {{ cfg.health.live_rooms }} live room(s), {{ cfg.health.live_participants }} participant(s)
              </span>
              <span v-else class="text-red-600">{{ cfg.health.error }}</span>
            </dd>
            <template v-if="cfg.join">
              <dt class="text-slate-500">New calls</dt>
              <dd>
                <span v-if="cfg.join.ok" class="text-emerald-700">Accepted</span>
                <span v-else class="text-red-600">
                  Rejected<template v-if="cfg.join.status"> ({{ cfg.join.status }})</template>: {{ cfg.join.message }}
                </span>
              </dd>
            </template>
          </dl>

          <div v-if="cfg.usage && !cfg.usage.error" class="mt-3 border-t border-slate-100 pt-3 text-sm">
            <div class="flex items-baseline justify-between gap-3">
              <p class="text-slate-600">
                <b class="font-semibold text-slate-900">~{{ fmt(cfg.usage.used_minutes) }}</b>
                <template v-if="cfg.usage.limit_minutes"> of {{ fmt(cfg.usage.limit_minutes) }}</template> min used
              </p>
              <p class="text-xs text-slate-500">Resets {{ resets(cfg.usage) }}</p>
            </div>
            <div v-if="pct(cfg.usage) !== null" class="mt-2 h-2 overflow-hidden rounded-full bg-slate-200">
              <div class="h-full rounded-full" :class="barClass(pct(cfg.usage))" :style="{ width: `${pct(cfg.usage)}%` }" />
            </div>
          </div>
          <p v-else-if="cfg.usage?.error" class="mt-3 text-xs text-slate-500">Usage unavailable: {{ cfg.usage.error }}</p>
        </li>
      </ul>

      <p class="mt-6 text-xs text-slate-500">
        “Quota used up” means LiveKit rejected a test join, or the estimate reached <code>LIVEKIT_MONTHLY_MINUTES</code>.
        Usage is KongKow's own estimate, cached for 5 minutes. LiveKit Cloud → Billing has the exact numbers.
      </p>
    </template>
  </main>
</template>
