<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { DisconnectReason } from 'livekit-client'
import { getRoom, fetchToken } from '../lib/rooms'
import { isConfigured } from '../lib/supabase'
import { isHostOf, markActive, clearActive, getActive } from '../composables/useGuest'
import PreJoin from '../components/PreJoin.vue'
import MeetingRoom from '../components/MeetingRoom.vue'
import AppFooter from '../components/AppFooter.vue'

const props = defineProps({ code: { type: String, required: true } })

const phase = ref('loading') // loading | notfound | ended | prejoin | joining | meeting | left | error
const room = ref(null)
const session = ref(null)
const busy = ref(false)
const joinError = ref('')
const leftReason = ref(null)
const endedMessage = ref('The host ended the call for everyone. The link still works — you can join again anytime.')

// Hanya untuk tampilan Pre-Join; hak host sebenarnya diputuskan server (is_host dari /api/get-token).
const hasHostSecret = computed(() => isHostOf(props.code))

async function load() {
  phase.value = 'loading'
  if (!isConfigured) return (phase.value = 'error')
  try {
    room.value = await getRoom(props.code)
    if (!room.value) return (phase.value = 'notfound')
    document.title = `${room.value.title} — KongKow`
    if (!room.value.is_active) return (phase.value = 'ended')
    // F5 di dalam room → langsung masuk lagi dengan preferensi yang sama
    const active = getActive(props.code)
    if (active) return onJoin(active)
    phase.value = 'prejoin'
  } catch {
    phase.value = 'error'
  }
}
onMounted(load)
watch(() => props.code, load)

async function onJoin(prefs) {
  busy.value = true
  joinError.value = ''
  if (phase.value !== 'prejoin') phase.value = 'joining'
  try {
    const t = await fetchToken(props.code, prefs.name)
    session.value = { ...t, prefs }
    markActive(props.code, prefs)
    phase.value = 'meeting'
  } catch (e) {
    clearActive(props.code)
    if (e.status === 410) {
      endedMessage.value = e.message
      phase.value = 'ended'
    } else {
      joinError.value = e.message
      phase.value = 'prejoin'
    }
  } finally {
    busy.value = false
  }
}

function onLeft(reason) {
  session.value = null
  leftReason.value = reason
  clearActive(props.code)
  phase.value = reason === DisconnectReason.ROOM_DELETED ? 'ended' : 'left'
}

const leftMessage = computed(() => {
  switch (leftReason.value) {
    case DisconnectReason.PARTICIPANT_REMOVED:
      return 'You were removed from the call by the host.'
    case DisconnectReason.DUPLICATE_IDENTITY:
      return 'You joined this room from another tab.'
    case DisconnectReason.CLIENT_INITIATED:
      return 'You left the call.'
    default:
      return 'You were disconnected from the call.'
  }
})
</script>

<template>
  <MeetingRoom v-if="phase === 'meeting' && session" :room="room" :session="session" @left="onLeft" />

  <div v-else class="flex min-h-full flex-col bg-white">
    <header class="flex items-center px-4 py-3 sm:px-8">
      <RouterLink to="/" class="flex items-center gap-2 text-lg font-semibold text-slate-900">
        <img src="/favicon.svg" alt="" class="size-8" /> KongKow
      </RouterLink>
    </header>

    <PreJoin v-if="phase === 'prejoin'" class="w-full flex-1" :room="room" :busy="busy" :error="joinError" :is-host="hasHostSecret" @join="onJoin" />

    <div v-else class="mx-auto w-full max-w-md flex-1 px-4 py-24 text-center">
      <p v-if="phase === 'loading'" class="text-slate-500">Checking room…</p>
      <p v-else-if="phase === 'joining'" class="text-slate-500">Rejoining the call…</p>

      <template v-else-if="phase === 'notfound'">
        <h1 class="text-2xl text-slate-900">Room not found</h1>
        <p class="mt-2 text-slate-600">Double-check the code <span class="font-mono">{{ code }}</span>.</p>
        <RouterLink to="/" class="btn-primary mt-8">Back to home</RouterLink>
      </template>

      <template v-else-if="phase === 'ended'">
        <h1 class="text-2xl text-slate-900">This call has ended</h1>
        <p class="mt-2 text-slate-600">{{ endedMessage }}</p>
        <div class="mt-8 flex justify-center gap-2">
          <button v-if="room?.is_active" class="btn-outline" @click="load">Join again</button>
          <RouterLink to="/" class="btn-primary">Back to home</RouterLink>
        </div>
      </template>

      <template v-else-if="phase === 'left'">
        <h1 class="text-2xl text-slate-900">{{ leftMessage }}</h1>
        <div class="mt-8 flex justify-center gap-2">
          <button v-if="leftReason !== DisconnectReason.PARTICIPANT_REMOVED" class="btn-outline" @click="load">Rejoin</button>
          <RouterLink to="/" class="btn-primary">Back to home</RouterLink>
        </div>
      </template>

      <template v-else>
        <h1 class="text-2xl text-slate-900">Something went wrong</h1>
        <p class="mt-2 text-slate-600">Could not load the room. Check your connection or Supabase configuration.</p>
        <button class="btn-primary mt-8" @click="load">Try again</button>
      </template>
    </div>

    <AppFooter />
  </div>
</template>
