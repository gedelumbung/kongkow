<script setup>
import { ref, shallowRef, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { Room, createLocalVideoTrack, createLocalAudioTrack, VideoPresets } from 'livekit-client'
import { displayName, NAME_MAX } from '../composables/useGuest'
import { useMicLevel } from '../composables/useMicLevel'
import { unlockSounds } from '../lib/sounds'
import { fetchPresence } from '../lib/rooms'
import { initials } from '../lib/avatar'
import Icon from './Icon.vue'
import VideoTrack from './VideoTrack.vue'
import AccountButton from './AccountButton.vue'
import Spinner from './Spinner.vue'
import AddToCalendar from './AddToCalendar.vue'
import { backgroundMode, backgroundSupported, applyBackground, backgroundLabel } from '../lib/background'
import BackgroundPicker from './BackgroundPicker.vue'
import { toast } from '../lib/toast'
import { user, googleLoginEnabled, needsNameInput } from '../composables/useAuth'

const props = defineProps({
  room: { type: Object, required: true },
  busy: Boolean,
  error: String,
  isHost: Boolean,
})
const emit = defineEmits(['join'])
const PREFS_KEY = 'kongkow_media_prefs'
const saved = (() => {
  try {
    return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}')
  } catch {
    return {}
  }
})()

const name = displayName // auto-fill dari localStorage (kongkow_display_name)
const micOn = ref(saved.micOn ?? true)
const camOn = ref(saved.camOn ?? true)
const devices = ref({ audioinput: [], videoinput: [], audiooutput: [] })
const audioInputId = ref(saved.audioInputId || '')
const videoInputId = ref(saved.videoInputId || '')
const audioOutputId = ref(saved.audioOutputId || '')
const videoTrack = shallowRef(null)
const audioTrack = shallowRef(null)
const camError = ref('')
const micError = ref('')
const starting = ref(true)
const canBlur = backgroundSupported()
const bgMenu = ref(false)
const bgBusy = ref(false)
const upcoming = computed(() => props.room.scheduled_at && new Date(props.room.scheduled_at) > new Date())

async function setBackground(mode) {
  if (mode === backgroundMode.value) return
  const prev = backgroundMode.value
  backgroundMode.value = mode
  if (!videoTrack.value) return
  bgBusy.value = true
  try {
    await applyBackground(videoTrack.value, mode)
  } catch (e) {
    backgroundMode.value = prev
    toast(e.message || 'Could not apply the background', { type: 'error' })
  } finally {
    bgBusy.value = false
  }
}

const level = useMicLevel(computed(() => audioTrack.value?.mediaStreamTrack || null))
const canJoin = computed(() => name.value.trim().length > 0 && !props.busy)
const scheduled = computed(() =>
  props.room.scheduled_at
    ? new Date(props.room.scheduled_at).toLocaleString('en-US', { dateStyle: 'full', timeStyle: 'short' })
    : null,
)

function mediaErrorMessage(e, what) {
  if (e?.name === 'NotAllowedError') return `${what[0].toUpperCase() + what.slice(1)} permission was denied. Allow it in your browser settings.`
  if (e?.name === 'NotFoundError') return `No ${what} detected.`
  if (e?.name === 'NotReadableError') return `Your ${what} is being used by another app.`
  return `Could not access your ${what}.`
}

async function startVideo() {
  videoTrack.value?.stop()
  videoTrack.value = null
  if (!camOn.value) return
  try {
    camError.value = ''
    const track = await createLocalVideoTrack({
      deviceId: videoInputId.value || undefined,
      resolution: VideoPresets.h720.resolution,
    })
    videoTrack.value = track
    if (canBlur && backgroundMode.value !== 'off') {
      bgBusy.value = true
      applyBackground(track)
        .catch(() => (backgroundMode.value = 'off'))
        .finally(() => (bgBusy.value = false))
    }
  } catch (e) {
    camError.value = mediaErrorMessage(e, 'camera')
    camOn.value = false
  }
}

async function startAudio() {
  audioTrack.value?.stop()
  audioTrack.value = null
  if (!micOn.value) return
  try {
    micError.value = ''
    audioTrack.value = await createLocalAudioTrack({
      deviceId: audioInputId.value || undefined,
      echoCancellation: true,
      noiseSuppression: true,
    })
  } catch (e) {
    micError.value = mediaErrorMessage(e, 'microphone')
    micOn.value = false
  }
}

async function refreshDevices() {
  const [a, v, o] = await Promise.all([
    Room.getLocalDevices('audioinput', false).catch(() => []),
    Room.getLocalDevices('videoinput', false).catch(() => []),
    Room.getLocalDevices('audiooutput', false).catch(() => []),
  ])
  const clean = (list) => list.filter((d) => d.deviceId)
  devices.value = { audioinput: clean(a), videoinput: clean(v), audiooutput: clean(o) }
  // Pilihan tersimpan yang sudah tidak ada -> kembali ke default
  if (audioInputId.value && !a.some((d) => d.deviceId === audioInputId.value)) audioInputId.value = ''
  if (videoInputId.value && !v.some((d) => d.deviceId === videoInputId.value)) videoInputId.value = ''
  if (audioOutputId.value && !o.some((d) => d.deviceId === audioOutputId.value)) audioOutputId.value = ''
}

const closeBgMenu = () => (bgMenu.value = false)
onMounted(async () => {
  document.addEventListener('click', closeBgMenu)
  await Promise.all([startVideo(), startAudio()])
  await refreshDevices()
  starting.value = false
  navigator.mediaDevices?.addEventListener?.('devicechange', refreshDevices)
})

onBeforeUnmount(() => {
  document.removeEventListener('click', closeBgMenu)
  navigator.mediaDevices?.removeEventListener?.('devicechange', refreshDevices)
  videoTrack.value?.stop()
  audioTrack.value?.stop()
})

watch(videoInputId, () => !starting.value && startVideo())
watch(audioInputId, () => !starting.value && startAudio())

async function toggleCam() {
  camOn.value = !camOn.value
  await startVideo()
}
async function toggleMic() {
  micOn.value = !micOn.value
  await startAudio()
}

function join() {
  if (!canJoin.value) return
  unlockSounds() // gesture pengguna → notifikasi suara boleh diputar nanti
  const media = {
    micOn: micOn.value,
    camOn: camOn.value,
    audioInputId: audioInputId.value,
    videoInputId: videoInputId.value,
    audioOutputId: audioOutputId.value,
  }
  const prefs = {
    name: name.value.trim().slice(0, NAME_MAX),
    micOn: micOn.value,
    camOn: camOn.value,
    audioInputId: audioInputId.value,
    videoInputId: videoInputId.value,
    audioOutputId: audioOutputId.value,
  }
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(media))
  } catch {}
  videoTrack.value?.stop()
  audioTrack.value?.stop()
  videoTrack.value = null
  audioTrack.value = null
  emit('join', prefs)
}

// Siapa yang sudah ada di call (seperti Google Meet), diperbarui berkala.
const presence = ref(null)
let presenceTimer = null
async function loadPresence() {
  if (document.hidden) return
  try {
    presence.value = await fetchPresence(props.room.room_code)
  } catch {
    /* tidak kritis — sembunyikan saja */
  }
}
onMounted(() => {
  loadPresence()
  presenceTimer = setInterval(loadPresence, 5000)
  document.addEventListener('visibilitychange', loadPresence)
})
onBeforeUnmount(() => {
  clearInterval(presenceTimer)
  document.removeEventListener('visibilitychange', loadPresence)
})

const presenceText = computed(() => {
  const p = presence.value
  if (!p) return ''
  if (!p.count) return 'No one else is here'
  const names = p.participants.map((x) => x.name)
  if (p.count === 1) return `${names[0]} is in this call`
  if (p.count === 2) return `${names[0]} and ${names[1]} are in this call`
  if (p.count === 3) return `${names[0]}, ${names[1]} and ${names[2]} are in this call`
  const rest = p.count - 2
  return `${names[0]}, ${names[1]} and ${rest} other${rest > 1 ? 's' : ''} are in this call`
})
const presenceFull = computed(() => presence.value?.full && !props.isHost)

const deviceLabel = (d, i, kind) => d.label || `${kind} ${i + 1}`
</script>

<template>
  <div class="mx-auto grid max-w-6xl items-center gap-8 px-4 py-6 sm:px-8 lg:grid-cols-[1.4fr_1fr] lg:py-12">
    <!-- Preview -->
    <div>
      <div class="relative aspect-video overflow-hidden rounded-2xl bg-slate-900 shadow-lg">
        <VideoTrack v-if="videoTrack" :track="videoTrack" mirror />
        <div v-else class="absolute inset-0 flex flex-col items-center justify-center gap-2 text-slate-300">
          <template v-if="starting"><Spinner :size="32" class="text-brand-400" /><span>Starting camera…</span></template>
          <span v-else>Camera is off</span>
          <span v-if="camError" class="px-6 text-center text-sm text-red-300">{{ camError }}</span>
        </div>
        <div class="absolute left-4 top-4 rounded-full bg-black/40 px-3 py-1 text-sm text-white">{{ name || 'You' }}</div>

        <!-- Background blur -->
        <div v-if="canBlur && camOn" class="absolute right-4 top-4" @click.stop>
          <button
            type="button"
            class="flex size-10 items-center justify-center rounded-full text-white transition"
            :class="backgroundMode !== 'off' ? 'bg-brand-400 text-ink!' : 'bg-black/40 hover:bg-black/60'"
            :title="backgroundMode === 'off' ? 'Backgrounds and effects' : `Background: ${backgroundLabel(backgroundMode)}`"
            @click="bgMenu = !bgMenu"
          >
            <Spinner v-if="bgBusy" :size="18" />
            <Icon v-else name="sparkles" :size="18" />
          </button>
        </div>
        <div v-if="bgMenu && canBlur && camOn" class="absolute right-3 top-16 z-10 max-h-[calc(100%-5rem)] w-80 max-w-[calc(100%-1.5rem)] overflow-y-auto rounded-xl bg-white p-3 text-sm text-slate-700 shadow-xl ring-1 ring-slate-200" @click.stop>
          <div class="mb-2 flex items-center justify-between">
            <p class="text-xs font-medium uppercase tracking-wide text-slate-400">Backgrounds</p>
            <button type="button" class="rounded-full p-1 text-slate-400 hover:bg-slate-100" aria-label="Close" @click="bgMenu = false"><Icon name="x" :size="14" /></button>
          </div>
          <BackgroundPicker :busy="bgBusy" @select="setBackground" />
          <p class="mt-2 text-[11px] text-slate-400">Uploaded images stay in this browser.</p>
        </div>

        <!-- Mic level -->
        <div v-if="micOn" class="absolute bottom-4 left-4 flex h-8 items-end gap-0.5 rounded-full bg-black/40 px-3 py-1.5" title="Microphone level">
          <span
            v-for="i in 10"
            :key="i"
            class="w-1 rounded-full transition-all duration-75"
            :class="level * 10 >= i ? 'bg-brand-400' : 'bg-white/30'"
            :style="{ height: `${30 + i * 7}%` }"
          />
        </div>

        <div class="absolute inset-x-0 bottom-4 flex justify-center gap-3">
          <button class="ctrl" :class="!micOn && 'ctrl-off'" :title="micOn ? 'Turn off microphone' : 'Turn on microphone'" @click="toggleMic">
            <Icon :name="micOn ? 'mic' : 'mic-off'" />
          </button>
          <button class="ctrl" :class="!camOn && 'ctrl-off'" :title="camOn ? 'Turn off camera' : 'Turn on camera'" @click="toggleCam">
            <Icon :name="camOn ? 'video' : 'video-off'" />
          </button>
        </div>
      </div>
      <p v-if="micError" class="mt-2 text-sm text-red-600">{{ micError }}</p>

      <!-- Device pickers -->
      <div class="mt-4 grid gap-2 sm:grid-cols-3">
        <label class="flex items-center gap-2 rounded-full border border-slate-200 px-3 py-1.5 text-sm text-slate-700">
          <Icon name="mic" :size="16" class="shrink-0 text-slate-500" />
          <select v-model="audioInputId" class="min-w-0 flex-1 truncate bg-transparent outline-none" aria-label="Microphone">
            <option value="">Default</option>
            <option v-for="(d, i) in devices.audioinput" :key="d.deviceId" :value="d.deviceId">{{ deviceLabel(d, i, 'Microphone') }}</option>
          </select>
        </label>
        <label v-if="devices.audiooutput.length" class="flex items-center gap-2 rounded-full border border-slate-200 px-3 py-1.5 text-sm text-slate-700">
          <Icon name="volume" :size="16" class="shrink-0 text-slate-500" />
          <select v-model="audioOutputId" class="min-w-0 flex-1 truncate bg-transparent outline-none" aria-label="Speaker">
            <option value="">Default</option>
            <option v-for="(d, i) in devices.audiooutput" :key="d.deviceId" :value="d.deviceId">{{ deviceLabel(d, i, 'Speaker') }}</option>
          </select>
        </label>
        <label class="flex items-center gap-2 rounded-full border border-slate-200 px-3 py-1.5 text-sm text-slate-700">
          <Icon name="video" :size="16" class="shrink-0 text-slate-500" />
          <select v-model="videoInputId" class="min-w-0 flex-1 truncate bg-transparent outline-none" aria-label="Camera">
            <option value="">Default</option>
            <option v-for="(d, i) in devices.videoinput" :key="d.deviceId" :value="d.deviceId">{{ deviceLabel(d, i, 'Camera') }}</option>
          </select>
        </label>
      </div>
    </div>

    <!-- Join panel -->
    <div class="text-center lg:text-left">
      <h1 class="text-2xl font-normal text-slate-900 sm:text-3xl">{{ room.title }}</h1>
      <p v-if="scheduled" class="mt-1 text-sm text-brand-700">{{ scheduled }}</p>
      <p v-if="room.description" class="mt-2 whitespace-pre-line text-sm text-slate-600">{{ room.description }}</p>
      <p class="mt-2 font-mono text-sm text-slate-400">{{ room.room_code }}</p>
      <AddToCalendar v-if="upcoming" :room="room" compact class="mt-3 justify-center lg:justify-start" />

      <!-- Siapa yang sudah ada di call -->
      <div v-if="presence" class="mt-4 flex flex-col items-center gap-2 lg:items-start" aria-live="polite">
        <div v-if="presence.count" class="flex -space-x-2">
          <span
            v-for="(p, i) in presence.participants.slice(0, 4)"
            :key="i"
            class="relative flex size-9 items-center justify-center rounded-full text-xs font-medium text-white ring-2 ring-white"
            :style="{ backgroundColor: p.color }"
            :title="p.is_host ? `${p.name} (host)` : p.name"
          >
            {{ initials(p.name) }}
            <span v-if="p.is_host" class="absolute -left-1 -top-1 flex size-4 items-center justify-center rounded-full bg-amber-400 text-amber-950 ring-2 ring-white">
              <Icon name="crown" :size="9" />
            </span>
          </span>
          <span
            v-if="presence.count > 4"
            class="flex size-9 items-center justify-center rounded-full bg-slate-200 text-xs font-medium text-slate-700 ring-2 ring-white"
          >+{{ presence.count - 4 }}</span>
        </div>
        <p class="text-sm text-slate-600">{{ presenceText }}</p>
        <p v-if="presenceFull" class="text-sm text-red-600">This call is full ({{ presence.max }} people). Try again later.</p>
      </div>

      <p v-if="isHost" class="mt-3 inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-sm text-amber-900">
        <Icon name="crown" :size="14" /> You are the host of this room
      </p>

      <form class="mt-6 space-y-4" @submit.prevent="join">
        <label v-if="needsNameInput" class="block text-left">
          <span class="mb-1 block text-sm font-medium text-slate-700">Display name</span>
          <input v-model="name" class="input" :maxlength="NAME_MAX" placeholder="Your name" required autofocus />
        </label>
        <div v-if="googleLoginEnabled" class="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-sm text-slate-500 lg:justify-start">
          <template v-if="!user">
            <span>Or skip typing your name next time:</span>
            <AccountButton compact />
          </template>
          <template v-else>
            <span>Joining as</span>
            <AccountButton />
          </template>
        </div>
        <div class="flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-slate-600 lg:justify-start">
          <button
            v-for="t in [
              { key: 'mic', on: micOn, onIcon: 'mic', offIcon: 'mic-off', label: 'Microphone', toggle: toggleMic },
              { key: 'cam', on: camOn, onIcon: 'video', offIcon: 'video-off', label: 'Camera', toggle: toggleCam },
            ]"
            :key="t.key"
            type="button"
            role="switch"
            :aria-checked="t.on"
            class="flex items-center gap-3 rounded-full border py-1.5 pl-3 pr-1.5 transition"
            :class="t.on ? 'border-brand-600/30 bg-brand-50 text-brand-800' : 'border-slate-200 bg-slate-50 text-slate-500'"
            @click="t.toggle"
          >
            <Icon :name="t.on ? t.onIcon : t.offIcon" :size="16" :class="t.on ? 'text-brand-700' : 'text-red-500'" />
            <span class="font-medium">{{ t.label }} {{ t.on ? 'on' : 'off' }}</span>
            <span class="relative h-6 w-11 shrink-0 rounded-full transition-colors" :class="t.on ? 'bg-brand-600' : 'bg-slate-300'">
              <span class="absolute top-0.5 size-5 rounded-full bg-white shadow transition-all" :class="t.on ? 'left-[22px]' : 'left-0.5'" />
            </span>
          </button>
        </div>
        <button class="btn-primary w-full py-3 text-base sm:w-auto sm:px-10" :disabled="!canJoin">
          <Spinner v-if="busy" />{{ busy ? 'Connecting…' : 'Join now' }}
        </button>
        <p v-if="error" class="text-sm text-red-600">{{ error }}</p>
      </form>
    </div>
  </div>
</template>
