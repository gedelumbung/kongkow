<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { createRoom, inviteLink, DEFAULT_TITLE } from '../lib/rooms'
import { displayName, myRooms, forgetHostedRoom, NAME_MAX } from '../composables/useGuest'
import { toast } from '../lib/toast'
import Icon from '../components/Icon.vue'
import Modal from '../components/Modal.vue'
import AppFooter from '../components/AppFooter.vue'
import HeroIllustration from '../components/HeroIllustration.vue'
import AccountButton from '../components/AccountButton.vue'
import Spinner from '../components/Spinner.vue'
import AddToCalendar from '../components/AddToCalendar.vue'
import LiveKitCard from '../components/LiveKitCard.vue'
import { needsNameInput, accountAvatar, user, signOut } from '../composables/useAuth'
import { initials, avatarColor } from '../lib/avatar'

const router = useRouter()

const name = displayName // alias lokal agar bisa dipakai v-model
const title = ref('')
const busy = ref(false)
const scheduleOpen = ref(false)
const createdRoom = ref(null)
const now = ref(new Date())
let clock

const form = ref(defaultForm())
function defaultForm() {
  const d = new Date(Date.now() + 60 * 60 * 1000)
  d.setMinutes(0, 0, 0)
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
  return { title: '', description: '', scheduledAt: local, maxParticipants: 25 }
}

const nameOk = computed(() => displayName.value.trim().length > 0)
const fmtClock = computed(() =>
  now.value.toLocaleString('en-US', { hour: '2-digit', minute: '2-digit', weekday: 'long', day: 'numeric', month: 'long' }),
)
const fmtDate = (s) =>
  new Date(s).toLocaleString('en-US', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const sortedRooms = computed(() =>
  [...myRooms.value].sort((a, b) => {
    const ta = new Date(a.scheduled_at || a.created_at).getTime()
    const tb = new Date(b.scheduled_at || b.created_at).getTime()
    return tb - ta
  }),
)

onMounted(() => (clock = setInterval(() => (now.value = new Date()), 30_000)))
onBeforeUnmount(() => clearInterval(clock))

async function create() {
  if (!nameOk.value || busy.value) return
  busy.value = true
  try {
    const room = await createRoom({ title: title.value })
    await router.push({ name: 'room', params: { code: room.room_code } })
  } catch (e) {
    toast(e.message, { type: 'error' })
  } finally {
    busy.value = false
  }
}

function openSchedule() {
  form.value = defaultForm()
  scheduleOpen.value = true
}

async function submitSchedule() {
  busy.value = true
  try {
    const room = await createRoom({
      title: form.value.title,
      description: form.value.description,
      scheduledAt: new Date(form.value.scheduledAt).toISOString(),
      maxParticipants: Math.min(100, Math.max(2, Number(form.value.maxParticipants) || 25)),
    })
    scheduleOpen.value = false
    createdRoom.value = room
  } catch (e) {
    toast(e.message, { type: 'error' })
  } finally {
    busy.value = false
  }
}

async function copy(code) {
  try {
    await navigator.clipboard.writeText(inviteLink(code))
    toast('Invite link copied')
  } catch {
    toast(inviteLink(code))
  }
}

function forget(r) {
  if (confirm(`Remove "${r.title}" from your list? You will no longer be the host of this room in this browser.`)) {
    forgetHostedRoom(r.room_code)
  }
}
</script>

<template>
  <div class="flex min-h-full flex-col bg-white">
    <header class="flex items-center justify-between px-4 py-3 sm:px-8">
      <RouterLink to="/" class="flex items-center gap-2 text-lg font-semibold text-slate-900">
        <img src="/favicon.svg" alt="" class="size-8" /> KongKow
      </RouterLink>
      <div class="flex items-center gap-4">
        <span class="hidden text-sm text-slate-600 md:inline">{{ fmtClock }}</span>
        <AccountButton />
      </div>
    </header>

    <main class="mx-auto grid w-full max-w-6xl flex-1 content-start gap-12 px-4 pb-16 pt-8 sm:px-8 lg:grid-cols-2 lg:pt-16">
      <section>
        <h1 class="text-4xl font-normal leading-tight tracking-tight text-slate-900 sm:text-5xl">
          Video meetings, instantly.
        </h1>
        <p class="mt-4 max-w-lg text-lg text-slate-600">
          No sign-up required, no installs. Enter your name — or sign in with Google so you never have to — create a room, share the link. Up to 25 people.
        </p>

        <form class="mt-8 max-w-md space-y-3" @submit.prevent="create">
          <label v-if="needsNameInput" class="block">
            <span class="mb-1 block text-sm font-medium text-slate-700">Your name</span>
            <input v-model="name" class="input" :maxlength="NAME_MAX" placeholder="Display name" autocomplete="name" required />
          </label>
          <div v-else-if="name" class="flex items-center gap-3 rounded-xl bg-brand-50 p-3 ring-1 ring-brand-100">
            <img v-if="accountAvatar" :src="accountAvatar" alt="" referrerpolicy="no-referrer" class="size-10 shrink-0 rounded-full" />
            <span v-else class="flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-medium text-white" :style="{ backgroundColor: avatarColor(name) }">{{ initials(name) }}</span>
            <div class="min-w-0 flex-1">
              <p class="text-xs text-slate-500">You'll appear in meetings as</p>
              <p class="truncate font-semibold text-slate-900">{{ name }}</p>
            </div>
            <button v-if="user" type="button" class="shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-medium text-brand-700 hover:bg-brand-100" @click="signOut">
              Not you?
            </button>
          </div>
          <label class="block">
            <span class="mb-1 block text-sm font-medium text-slate-700">Room title <span class="font-normal text-slate-400">(optional)</span></span>
            <input v-model="title" class="input" maxlength="150" :placeholder="DEFAULT_TITLE" />
          </label>
          <div class="flex flex-wrap items-center gap-2 pt-1">
            <button class="btn-primary" :disabled="!nameOk || busy">
              <Spinner v-if="busy" /><Icon v-else name="video" :size="18" /> {{ busy ? 'Creating…' : 'Create KongKow Room' }}
            </button>
            <button type="button" class="btn-ghost" :disabled="!nameOk || busy" @click="openSchedule">
              <Icon name="calendar" :size="18" /> Schedule
            </button>
          </div>
        </form>


        <div class="mt-10 max-w-md border-t border-slate-200 pt-4 text-sm text-slate-500">
          <kbd class="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs">Ctrl/⌘ + D</kbd> toggle mic ·
          <kbd class="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs">Ctrl/⌘ + E</kbd> toggle camera
        </div>

        <LiveKitCard />
      </section>

      <section v-if="sortedRooms.length" class="self-start rounded-2xl bg-slate-50 p-5 ring-1 ring-slate-200 sm:p-6">
        <h2 class="font-semibold text-slate-900">Your rooms</h2>
        <p class="mt-0.5 text-xs text-slate-500">Saved in this browser. You automatically join as host.</p>
        <ul class="mt-4 space-y-2">
          <li v-for="r in sortedRooms" :key="r.room_code" class="flex items-center justify-between gap-3 rounded-xl bg-white p-4 ring-1 ring-slate-200">
            <div class="min-w-0">
              <p class="truncate font-medium text-slate-900">{{ r.title }}</p>
              <p v-if="r.scheduled_at" class="text-sm text-brand-700">{{ fmtDate(r.scheduled_at) }}</p>
              <p class="font-mono text-xs text-slate-400">{{ r.room_code }}</p>
              <AddToCalendar v-if="r.scheduled_at && new Date(r.scheduled_at) > now" :room="r" compact class="mt-2" />
            </div>
            <div class="flex shrink-0 items-center gap-1">
              <button class="rounded-full p-2 text-slate-500 hover:bg-slate-100" title="Copy link" @click="copy(r.room_code)"><Icon name="copy" :size="16" /></button>
              <button class="rounded-full p-2 text-slate-500 hover:bg-slate-100" title="Remove from list" @click="forget(r)"><Icon name="trash" :size="16" /></button>
              <RouterLink :to="{ name: 'room', params: { code: r.room_code } }" class="btn-primary px-4 py-1.5">Start</RouterLink>
            </div>
          </li>
        </ul>
      </section>

      <section v-else class="hidden items-center justify-center lg:flex">
        <HeroIllustration />
      </section>
    </main>

    <AppFooter />

    <Modal v-if="createdRoom" title="Your scheduled room is ready" @close="createdRoom = null">
      <p class="text-sm text-slate-600">Share this link with participants. The room is also saved under “Your rooms”.</p>
      <div class="mt-4 flex items-center gap-2 rounded-lg bg-slate-100 p-3">
        <span class="flex-1 truncate font-mono text-sm">{{ inviteLink(createdRoom.room_code) }}</span>
        <button class="rounded-full p-2 hover:bg-slate-200" title="Copy" @click="copy(createdRoom.room_code)"><Icon name="copy" :size="18" /></button>
      </div>
      <div class="mt-4">
        <p class="mb-2 text-sm font-medium text-slate-700">Add to your calendar</p>
        <AddToCalendar :room="createdRoom" />
      </div>
      <p class="mt-3 text-xs text-slate-500">Host access is stored only in this browser. Open the room from this same browser to stay the host.</p>
      <div class="mt-6 flex justify-end gap-2">
        <button class="btn-ghost" @click="createdRoom = null">Close</button>
        <RouterLink :to="{ name: 'room', params: { code: createdRoom.room_code } }" class="btn-primary">Join now</RouterLink>
      </div>
    </Modal>

    <Modal v-if="scheduleOpen" title="Schedule a room" wide @close="scheduleOpen = false">
      <form class="space-y-4" @submit.prevent="submitSchedule">
        <label class="block">
          <span class="mb-1 block text-sm font-medium text-slate-700">Title</span>
          <input v-model="form.title" class="input" maxlength="150" :placeholder="DEFAULT_TITLE" />
        </label>
        <label class="block">
          <span class="mb-1 block text-sm font-medium text-slate-700">Description</span>
          <textarea v-model="form.description" class="input" rows="3" placeholder="Agenda, notes, etc. (optional)" />
        </label>
        <div class="grid gap-4 sm:grid-cols-2">
          <label class="block">
            <span class="mb-1 block text-sm font-medium text-slate-700">Start time</span>
            <input v-model="form.scheduledAt" type="datetime-local" class="input" required />
          </label>
          <label class="block">
            <span class="mb-1 block text-sm font-medium text-slate-700">Max participants</span>
            <input v-model="form.maxParticipants" type="number" min="2" max="100" class="input" />
          </label>
        </div>
        <div class="flex justify-end gap-2 pt-2">
          <button type="button" class="btn-ghost" @click="scheduleOpen = false">Cancel</button>
          <button class="btn-primary" :disabled="busy"><Spinner v-if="busy" />{{ busy ? 'Saving…' : 'Save schedule' }}</button>
        </div>
      </form>
    </Modal>
  </div>
</template>
