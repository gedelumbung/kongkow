<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { MAX_BREAKOUTS, BREAKOUT_NAME_MAX, ANNOUNCEMENT_MAX, shuffleInto } from '../lib/breakout'
import { formatCountdown } from '../composables/useBreakout'
import { isHostParticipant } from '../lib/participant'
import { toast } from '../lib/toast'
import Icon from './Icon.vue'
import Spinner from './Spinner.vue'

/** Panel host: menyiapkan breakout room, lalu memantau dan mengaturnya selama berjalan. */
const props = defineProps({
  breakout: { type: Object, required: true },
  participants: { type: Array, required: true },
  currentRoom: { type: Number, required: true },
})
const emit = defineEmits(['close'])

const TIMERS = [5, 10, 15, 20, 30, 45, 60]
const state = computed(() => props.breakout.state.value)
const active = computed(() => props.breakout.active.value)
const busy = computed(() => props.breakout.busy.value)

onMounted(() => props.breakout.setPanelOpen(true))
onBeforeUnmount(() => props.breakout.setPanelOpen(false))

async function run(fn) {
  try {
    await fn()
    return true
  } catch (e) {
    toast(e.message, { type: 'error' })
    return false
  }
}

// ---- Persiapan ----
const count = ref(2)
const names = ref(Array.from({ length: MAX_BREAKOUTS }, (_, i) => `Room ${i + 1}`))
const minutes = ref(0)
const assignments = ref({}) // identity -> n
const people = computed(() =>
  props.participants
    .filter((p) => !p.isLocal && !isHostParticipant(p))
    .map((p) => ({ identity: p.identity, name: p.name || 'Guest' }))
    .sort((a, b) => a.name.localeCompare(b.name)),
)
const unassigned = computed(() => people.value.filter((p) => !assignments.value[p.identity]).length)
const shuffle = () => (assignments.value = shuffleInto(people.value.map((p) => p.identity), count.value))
const clearAll = () => (assignments.value = {})
function setCount(n) {
  count.value = Math.min(MAX_BREAKOUTS, Math.max(1, n))
}
// Room dikurangi → peserta di room yang hilang kembali belum terbagi
watch(count, (n) => {
  assignments.value = Object.fromEntries(Object.entries(assignments.value).filter(([, r]) => r <= n))
})
shuffle()

function start() {
  const present = new Set(people.value.map((p) => p.identity))
  return run(() =>
    props.breakout.start({
      rooms: names.value.slice(0, count.value),
      assignments: Object.fromEntries(Object.entries(assignments.value).filter(([id, n]) => n && present.has(id))),
      minutes: minutes.value || null,
    }),
  )
}

// ---- Sedang berjalan ----
const groups = computed(() => {
  if (!active.value) return []
  const list = state.value.people || []
  return [{ n: 0, name: 'Main room' }, ...state.value.rooms].map((r) => ({ ...r, people: list.filter((p) => p.n === r.n) }))
})
const message = ref('')
const sending = ref(false)
async function announce() {
  const text = message.value.trim()
  if (!text || sending.value) return
  sending.value = true
  if (await run(() => props.breakout.announce(text))) {
    message.value = ''
    toast('Announcement sent to all rooms')
  }
  sending.value = false
}
async function setTimer(e) {
  const value = Number(e.target.value)
  e.target.value = ''
  await run(() => props.breakout.setTimer(value || null))
}
async function assign(person, e) {
  const ok = await run(() => props.breakout.assign(person.identity, Number(e.target.value)))
  if (!ok) e.target.value = String(person.n)
}
</script>

<template>
  <div class="flex h-full flex-col">
    <div class="flex items-center justify-between px-4 py-3">
      <h2 class="font-medium text-white">Breakout rooms</h2>
      <button class="rounded-full p-1.5 text-slate-300 hover:bg-white/10" aria-label="Close" @click="emit('close')"><Icon name="x" /></button>
    </div>

    <!-- Persiapan -->
    <template v-if="!active">
      <div class="scrollbar-thin flex-1 space-y-5 overflow-y-auto px-4 pb-4 text-sm text-slate-200">
        <p class="text-slate-400">Split people into smaller rooms. They move automatically when you open the rooms. You stay in the main room and can visit any of them.</p>

        <div class="flex items-center justify-between">
          <span>Number of rooms</span>
          <div class="flex items-center gap-3">
            <button class="size-8 rounded-full bg-white/10 text-lg leading-none hover:bg-white/20 disabled:opacity-40" aria-label="Fewer rooms" :disabled="count <= 1" @click="setCount(count - 1)">−</button>
            <span class="w-4 text-center font-medium text-white">{{ count }}</span>
            <button class="size-8 rounded-full bg-white/10 text-lg leading-none hover:bg-white/20 disabled:opacity-40" aria-label="More rooms" :disabled="count >= MAX_BREAKOUTS" @click="setCount(count + 1)">+</button>
          </div>
        </div>

        <div class="space-y-2">
          <input v-for="i in count" :key="i" v-model="names[i - 1]" class="input-dark" :maxlength="BREAKOUT_NAME_MAX" :aria-label="`Name of room ${i}`" :placeholder="`Room ${i}`" />
        </div>

        <label class="flex items-center justify-between gap-3">
          <span>Close automatically</span>
          <select v-model.number="minutes" class="input-dark w-36 [&>option]:text-slate-900">
            <option :value="0">No time limit</option>
            <option v-for="m in TIMERS" :key="m" :value="m">After {{ m }} min</option>
          </select>
        </label>

        <div>
          <div class="mb-2 flex items-center justify-between">
            <span class="font-medium text-white">People ({{ people.length }})</span>
            <span class="flex gap-3 text-xs text-brand-400">
              <button class="hover:underline" @click="shuffle">Shuffle</button>
              <button class="hover:underline" @click="clearAll">Clear</button>
            </span>
          </div>
          <p v-if="!people.length" class="text-slate-400">No one else is here yet.</p>
          <ul class="space-y-1.5">
            <li v-for="p in people" :key="p.identity" class="flex items-center justify-between gap-3">
              <span class="min-w-0 truncate">{{ p.name }}</span>
              <select
                class="input-dark w-36 shrink-0 py-1.5 [&>option]:text-slate-900"
                :aria-label="`Room for ${p.name}`"
                :value="assignments[p.identity] || 0"
                @change="assignments = { ...assignments, [p.identity]: Number($event.target.value) }"
              >
                <option :value="0">Main room</option>
                <option v-for="i in count" :key="i" :value="i">{{ names[i - 1].trim() || `Room ${i}` }}</option>
              </select>
            </li>
          </ul>
          <p v-if="people.length && unassigned" class="mt-2 text-xs text-slate-400">{{ unassigned }} staying in the main room</p>
        </div>
      </div>
      <div class="border-t border-white/10 p-4">
        <button class="btn w-full bg-brand-400 text-ink hover:bg-brand-400/90" :disabled="busy || !state" @click="start"><Spinner v-if="busy" :size="16" /> Open rooms</button>
      </div>
    </template>

    <!-- Sedang berjalan -->
    <template v-else>
      <div class="scrollbar-thin flex-1 space-y-4 overflow-y-auto px-4 pb-4 text-sm text-slate-200">
        <div class="flex items-center justify-between gap-3">
          <span>{{ breakout.secondsLeft.value === null ? 'No time limit' : `Closes in ${formatCountdown(breakout.secondsLeft.value)}` }}</span>
          <select class="input-dark w-36 py-1.5 [&>option]:text-slate-900" aria-label="Change timer" :disabled="busy" @change="setTimer">
            <option value="" selected disabled>Change timer</option>
            <option value="0">No time limit</option>
            <option v-for="m in TIMERS" :key="m" :value="m">{{ m }} min from now</option>
          </select>
        </div>

        <form class="flex gap-2" @submit.prevent="announce">
          <input v-model="message" class="input-dark" :maxlength="ANNOUNCEMENT_MAX" placeholder="Message to all rooms" aria-label="Message to all rooms" />
          <button class="shrink-0 rounded-lg bg-white/10 px-3 hover:bg-white/20 disabled:opacity-40" title="Send to all rooms" :disabled="!message.trim() || sending"><Icon name="send" :size="16" /></button>
        </form>

        <section v-for="g in groups" :key="g.n" class="rounded-xl bg-white/5 p-3 ring-1 ring-white/10">
          <div class="flex items-center justify-between gap-2">
            <h3 class="min-w-0 truncate font-medium text-white">{{ g.name }} <span class="text-slate-400">({{ g.people.length }})</span></h3>
            <span v-if="g.n === currentRoom" class="shrink-0 text-xs text-brand-400">You're here</span>
            <button v-else class="shrink-0 text-xs font-medium text-brand-400 hover:underline disabled:opacity-40" :disabled="busy" @click="run(() => breakout.move(g.n))">Join</button>
          </div>
          <ul v-if="g.people.length" class="mt-2 space-y-1.5">
            <li v-for="p in g.people" :key="p.identity" class="flex items-center justify-between gap-3">
              <span class="flex min-w-0 items-center gap-1.5"><span class="truncate">{{ p.name }}</span><Icon v-if="p.is_host" name="crown" :size="12" class="shrink-0 text-amber-300" /></span>
              <select
                v-if="!p.is_host"
                class="input-dark w-32 shrink-0 py-1 text-xs [&>option]:text-slate-900"
                :aria-label="`Move ${p.name}`"
                :value="p.n"
                :disabled="busy"
                @change="assign(p, $event)"
              >
                <option :value="0">Main room</option>
                <option v-for="r in state.rooms" :key="r.n" :value="r.n">{{ r.name }}</option>
              </select>
            </li>
          </ul>
          <p v-else class="mt-1 text-xs text-slate-500">Empty</p>
        </section>
      </div>
      <div class="border-t border-white/10 p-4">
        <button class="btn w-full bg-red-600 text-white hover:bg-red-500" :disabled="busy" @click="run(() => breakout.end())">Close all rooms</button>
      </div>
    </template>
  </div>
</template>
