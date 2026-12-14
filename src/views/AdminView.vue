<script setup>
import { ref, computed, onMounted } from 'vue'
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

const label = (cfg) => (cfg.id === 0 ? 'Default' : `Config #${cfg.id}`)

const RED = 'bg-red-50 text-red-700'
/** Satu status ringkas per config: badge + keterangan singkat bila ada masalah. */
function state(cfg) {
  if (!cfg.complete) return { text: 'Incomplete', class: RED, detail: `Missing URL, key or secret (LIVEKIT_*${cfg.env_suffix})` }
  if (!cfg.health.ok) return { text: 'Not connected', class: RED, detail: cfg.health.error }
  if (cfg.quota === 'exhausted') return { text: 'Quota used up', class: 'bg-red-600 text-white' }
  if (cfg.quota === 'low') return { text: 'Almost used up', class: 'bg-amber-50 text-amber-700' }
  if (cfg.quota === 'ok') return { text: 'Ready', class: 'bg-emerald-50 text-emerald-700' }
  return { text: 'Unknown', class: 'bg-slate-100 text-slate-600', detail: cfg.join?.message }
}
/** Config aktif paling atas, sisanya sesuai urutan slot. */
const sortedConfigs = computed(() => [...(data.value?.configs || [])].sort((a, b) => b.active - a.active || a.id - b.id))

onMounted(load)
</script>

<template>
  <main class="mx-auto min-h-screen max-w-3xl px-4 py-6 sm:py-10">
    <header>
      <div class="flex items-center justify-between gap-3">
        <RouterLink to="/" class="text-sm text-slate-500 hover:text-slate-700">← KongKow</RouterLink>
        <div v-if="data" class="flex gap-2">
          <button
            class="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-50"
            :disabled="loading"
            @click="load"
          >
            <Spinner v-if="loading" :size="14" />Refresh
          </button>
          <button class="h-9 rounded-lg px-3 text-sm text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50" @click="logout">Log out</button>
        </div>
      </div>
      <h1 class="mt-3 text-xl font-semibold text-slate-900 sm:text-2xl">LiveKit configs</h1>
      <p class="mt-1 text-sm text-slate-600">New calls use the active config. Running calls stay where they are.</p>
    </header>

    <form v-if="!data" class="mt-6 rounded-xl sm:max-w-sm bg-white p-5 ring-1 ring-slate-200" @submit.prevent="load">
      <label for="admin-password" class="block text-sm font-medium text-slate-700">Admin password</label>
      <input
        id="admin-password"
        v-model="password"
        type="password"
        autocomplete="current-password"
        class="mt-1.5 w-full rounded-lg border-0 px-3 py-2.5 text-base text-slate-900 ring-1 ring-slate-300 focus:ring-2 focus:ring-brand-500 focus:outline-none"
        required
      />
      <button
        type="submit"
        class="mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-brand-600 font-medium text-white hover:bg-brand-700 disabled:opacity-60"
        :disabled="loading || !password"
      >
        <Spinner v-if="loading" :size="16" />Sign in
      </button>
    </form>

    <template v-else>
      <p v-if="!data.configs.length" class="mt-6 rounded-xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200">
        No LiveKit config found. Add <code>LIVEKIT_URL_1</code>, <code>LIVEKIT_API_KEY_1</code> and <code>LIVEKIT_API_SECRET_1</code> in Netlify, then redeploy.
      </p>

      <ul class="mt-6 grid grid-cols-2 gap-2 sm:gap-3">
        <li
          v-for="cfg in sortedConfigs"
          :key="cfg.id"
          class="flex min-w-0 flex-col rounded-xl p-3 sm:p-4"
          :class="[
            cfg.quota === 'exhausted' ? 'bg-red-50' : 'bg-white',
            cfg.active ? 'ring-2 ring-brand-500' : cfg.quota === 'exhausted' ? 'ring-1 ring-red-300' : 'ring-1 ring-slate-200',
          ]"
        >
          <h2 class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-slate-900 sm:text-base">
            {{ label(cfg) }}
            <span v-if="cfg.active" class="rounded-full bg-brand-600 px-2 py-0.5 text-[11px] font-medium text-white">Active</span>
          </h2>
          <span class="mt-1.5 self-start rounded-full px-2 py-0.5 text-[11px] font-medium sm:text-xs" :class="state(cfg).class">{{ state(cfg).text }}</span>
          <p class="mt-2 truncate text-[11px] text-slate-500 sm:text-xs" :title="cfg.host">{{ cfg.host || '—' }}</p>
          <p class="truncate font-mono text-[11px] text-slate-500 sm:text-xs">{{ cfg.api_key || 'No API key' }}</p>

          <p v-if="state(cfg).detail" class="mt-2 text-[11px] break-words text-red-600 sm:text-xs">{{ state(cfg).detail }}</p>

          <p v-if="cfg.health.ok && cfg.health.live_rooms" class="mt-2 text-[11px] text-slate-500 sm:text-xs">
            {{ cfg.health.live_rooms }} live call(s) · {{ cfg.health.live_participants }} people
          </p>

          <div class="flex-1" />
          <button
            v-if="!cfg.active"
            class="mt-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50"
            :class="state(cfg).text === 'Ready' ? 'bg-brand-600 text-white hover:bg-brand-700' : 'text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50'"
            :disabled="!cfg.complete || switching !== null"
            @click="activate(cfg)"
          >
            <Spinner v-if="switching === cfg.id" :size="14" />Activate
          </button>
        </li>
      </ul>

    </template>
  </main>
</template>
