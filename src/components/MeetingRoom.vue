<script setup>
import { ref, computed, provide, watch, onMounted, onBeforeUnmount } from 'vue'
import { DisconnectReason } from 'livekit-client'
import { useMeeting } from '../composables/useMeeting'
import { useRoomRealtime } from '../composables/useRoomRealtime'
import { usePictureInPicture } from '../composables/usePictureInPicture'
import { useCollab } from '../composables/useCollab'
import { useBreakout, formatCountdown } from '../composables/useBreakout'
import { BREAKOUT_TOPIC } from '../lib/breakout'
import { isHostParticipant } from '../lib/participant'
import { moderate as moderateApi, endRoom, inviteLink } from '../lib/rooms'
import { isUnloading } from '../composables/useGuest'
import { toast } from '../lib/toast'
import { playJoin, playLeave, playMessage, unlockOnFirstGesture } from '../lib/sounds'
import Icon from './Icon.vue'
import Modal from './Modal.vue'
import VideoGrid from './VideoGrid.vue'
import StageView from './StageView.vue'
import ControlBar from './ControlBar.vue'
import ChatPanel from './ChatPanel.vue'
import ParticipantsPanel from './ParticipantsPanel.vue'
import ReactionsLayer from './ReactionsLayer.vue'
import SettingsModal from './SettingsModal.vue'
import PipView from './PipView.vue'
import Spinner from './Spinner.vue'
import LayoutModal from './LayoutModal.vue'
import ActivitiesPanel from './ActivitiesPanel.vue'
import Whiteboard from './Whiteboard.vue'
import BreakoutPanel from './BreakoutPanel.vue'

const props = defineProps({
  room: { type: Object, required: true },
  session: { type: Object, required: true }, // { token, url, identity, is_host, prefs, breakout, collab }
  moving: Boolean, // sedang mengambil token untuk room tujuan
})
const emit = defineEmits(['left', 'move'])
const code = props.room.room_code
const myName = props.session.prefs.name
const breakoutRoom = props.session.breakout // { n, name, channel } | null = room utama
const currentRoom = breakoutRoom?.n || 0
// Hak moderasi ditentukan server (SHA-256 host_secret cocok) — Addendum §4 RoomView
const isHost = props.session.is_host === true

const meeting = useMeeting({
  onLocalForcedMute: () => toast('The host muted your microphone'),
  onLocalForcedStopShare: () => toast('The host stopped your presentation'),
  onParticipantJoined: () => playJoin(),
  onParticipantLeft: () => playLeave(),
  onServerData: (topic, msg) => topic === BREAKOUT_TOPIC && breakout.onServerMessage(msg),
  onReconnected: () => breakout.sync(),
  onBackgroundError: () => toast('Background blur is not available on this device', { type: 'error' }),
})

const rt = useRoomRealtime({
  code,
  channelName: breakoutRoom?.channel || code,
  persist: !breakoutRoom,
  identity: props.session.identity,
  name: myName,
  onIncomingMessage(msg) {
    playMessage()
    showChatPreview(msg)
  },
  onControl(payload) {
    if (payload.type === 'stop-share-request' && meeting.sharing.value) {
      meeting.stopScreenShare()
      toast(`${payload.fromName} took over the presentation`)
    }
    if (payload.type === 'lower-hand' && payload.from !== props.session.identity) toast('The host lowered your hand')
  },
})

// ---- Activities: polls, Q&A, pin pesan, whiteboard ----
const activitiesTab = ref('polls')
const activityBadge = ref(false)
const wbOpen = ref(false)
let wbToastShown = false
const collab = useCollab({
  rt,
  identity: props.session.identity,
  name: myName,
  isHostIdentity: (id) => {
    const p = meeting.participants.value.find((x) => x.identity === id)
    return !!p && isHostParticipant(p)
  },
  onEvent(kind, data) {
    if (kind === 'poll') {
      toast(`${data.by} started a poll: “${data.question}”`)
      activitiesTab.value = 'polls'
      if (panel.value !== 'activities') activityBadge.value = true
    } else if (kind === 'question' && isHost && panel.value !== 'activities') {
      activityBadge.value = true
    } else if (kind === 'stroke' && !wbOpen.value && !wbToastShown) {
      wbToastShown = true
      toast('Someone is drawing on the whiteboard. Open it from Activities.')
      activityBadge.value = true
    }
  },
})
collab.restore(props.session.collab)

// ---- Breakout room ----
const announcement = ref(null) // { from, text }
const breakout = useBreakout({
  code,
  name: myName,
  currentRoom,
  onMove: () => emit('move', { prefs: meeting.currentPrefs(), collab: collab.snapshot() }),
  onAnnounce(msg) {
    announcement.value = msg
    playMessage()
  },
})
const assignedRoom = computed(() => {
  const s = breakout.state.value
  return s?.active && !currentRoom && s.assigned ? s.rooms.find((r) => r.n === s.assigned) : null
})
const showBreakoutBar = computed(() => !!breakoutRoom || !!assignedRoom.value || (isHost && breakout.active.value))
// Toast turun ke bawah bar breakout supaya tombolnya tidak tertutup
watch(showBreakoutBar, (on) => {
  if (on) document.documentElement.style.setProperty('--toast-top', '6.5rem')
  else document.documentElement.style.removeProperty('--toast-top')
}, { immediate: true })
async function moveTo(n) {
  try {
    await breakout.move(n)
  } catch (e) {
    toast(e.message, { type: 'error' })
  }
}
watch(breakout.secondsLeft, (s, prev) => {
  if (breakoutRoom && s !== null && s <= 60 && prev > 60) toast('Breakout rooms close in 1 minute')
})

function toggleWhiteboard() {
  wbOpen.value = !wbOpen.value
  if (wbOpen.value) {
    wbToastShown = true
    if (window.matchMedia('(max-width: 767px)').matches) panel.value = null // panel menutupi papan di HP
  }
}
function closeWhiteboard() {
  wbOpen.value = false
  wbToastShown = false
}

// ---- Picture-in-Picture saat presenting ----
const pip = usePictureInPicture()
let pipForShare = false
async function openPip(reason = 'manual') {
  try {
    const wasOpen = !!pip.pipWindow.value
    await pip.open()
    if (!wasOpen) pipForShare = reason === 'share'
  } catch {
    // Butuh gesture pengguna; kalau ditolak, pengguna bisa membukanya lewat tombol.
  }
}
const openSharePip = () => openPip('share')
function backToCall() {
  window.focus()
  pip.close()
}
// Auto picture-in-picture (Chrome): browser membuka PiP sendiri saat pengguna pindah tab.
function setAutoPip(enabled) {
  try {
    navigator.mediaSession?.setActionHandler('enterpictureinpicture', enabled ? openSharePip : null)
  } catch {
    // Action belum didukung browser ini
  }
}
watch(meeting.sharing, (on) => {
  if (!pip.supported) return
  setAutoPip(on)
  if (!on && pipForShare) pip.close()
})

const panel = ref(null) // 'chat' | 'people' | 'activities' | 'breakout' | null
watch(panel, (p) => {
  if (p === 'activities') activityBadge.value = false
})

// ---- Tooltip pesan chat baru (saat panel chat tertutup) ----
const chatPreview = ref(null)
let previewTimer
function showChatPreview(msg) {
  if (panel.value === 'chat') return
  chatPreview.value = { id: msg.id, name: msg.name || 'Someone', text: msg.text }
  clearTimeout(previewTimer)
  previewTimer = setTimeout(hideChatPreview, 5000)
}
function hideChatPreview() {
  clearTimeout(previewTimer)
  chatPreview.value = null
}
watch(panel, (p) => {
  if (p === 'chat') hideChatPreview()
})
const settingsOpen = ref(false)
const takeover = ref(null)
const confirmEnd = ref(false)
const pinned = ref(null) // { identity, kind }
let leftEmitted = false
let disposed = false // pindah room: putusnya koneksi lama bukan berarti keluar dari call

// ---- Context untuk komponen anak ----
function togglePin(identity, kind = 'camera') {
  if (!identity || (pinned.value?.identity === identity && pinned.value?.kind === kind)) pinned.value = null
  else pinned.value = { identity, kind }
}

async function moderate(action, identity, name) {
  try {
    await moderateApi(code, action, identity, currentRoom)
    const msg = {
      mute: `${name} was muted`,
      mute_all: 'Everyone was muted',
      stop_share: `Stopped ${name}'s presentation`,
      kick: `${name} was removed`,
    }[action]
    if (msg) toast(msg)
  } catch (e) {
    toast(e.message, { type: 'error' })
  }
}

provide('meeting', {
  version: meeting.version,
  lastSpoke: meeting.lastSpoke,
  handOrder: rt.handOrder,
  pinned,
  togglePin,
  moderate,
  isHost,
  localIdentity: props.session.identity,
})

// ---- Layout ----
const LAYOUT_KEY = 'kongkow_layout'
const layout = ref((() => {
  try {
    return localStorage.getItem(LAYOUT_KEY) || 'auto'
  } catch {
    return 'auto'
  }
})())
const layoutOpen = ref(false)
watch(layout, (v) => {
  try {
    localStorage.setItem(LAYOUT_KEY, v)
  } catch {}
})

/** Pembicara aktif untuk Spotlight/Sidebar: peserta lain yang terakhir bicara, kalau tidak ada diri sendiri. */
const activeSpeaker = computed(() => {
  meeting.version.value
  const list = meeting.participants.value
  const others = list.filter((p) => !p.isLocal)
  if (!others.length) return list[0] || null
  return others.reduce((a, b) => ((meeting.lastSpoke.get(b.identity) || 0) > (meeting.lastSpoke.get(a.identity) || 0) ? b : a))
})

const stageItem = computed(() => {
  meeting.version.value
  const shares = meeting.screenShares.value
  if (pinned.value) {
    const p = meeting.participants.value.find((x) => x.identity === pinned.value.identity)
    if (p && pinned.value.kind === 'screen') {
      const s = shares.find((x) => x.participant === p)
      if (s) return { kind: 'screen', participant: p }
    } else if (p) {
      return { kind: 'camera', participant: p }
    }
  }
  if (layout.value === 'tiled') return null
  if (shares[0]) return { kind: 'screen', participant: shares[0].participant }
  if (layout.value !== 'auto' && activeSpeaker.value) return { kind: 'camera', participant: activeSpeaker.value }
  return null
})
const extraScreens = computed(() =>
  meeting.screenShares.value.filter((s) => !(stageItem.value?.kind === 'screen' && s.participant === stageItem.value.participant)),
)
// Lepas pin jika peserta yang di-pin keluar
watch(meeting.participants, (list) => {
  if (pinned.value && !list.some((p) => p.identity === pinned.value.identity)) pinned.value = null
})

// ---- Aksi ----
async function toggleMic() {
  try {
    await meeting.toggleMic()
  } catch {
    toast('Could not access your microphone', { type: 'error' })
  }
}
async function toggleCam() {
  try {
    await meeting.toggleCam()
  } catch {
    toast('Could not access your camera', { type: 'error' })
  }
}

async function toggleShare() {
  if (meeting.sharing.value) return meeting.stopScreenShare()
  const current = meeting.screenShares.value.find((s) => !s.participant.isLocal)
  if (current) {
    // Single Presenter Policy: minta konfirmasi sebelum mengambil alih
    takeover.value = { identity: current.participant.identity, name: current.participant.name }
    return
  }
  await startShare()
}

async function startShare(takeoverFrom = null) {
  takeover.value = null
  try {
    await meeting.startScreenShare()
    if (takeoverFrom) rt.sendControl({ type: 'stop-share-request', target: takeoverFrom.identity })
    pinned.value = null
    openSharePip()
  } catch (e) {
    if (!['NotAllowedError', 'AbortError'].includes(e?.name)) toast('Could not share your screen', { type: 'error' })
  }
}

function toggleHand() {
  rt.setHand(!rt.myHand.value)
}
function lowerHand(identity) {
  if (identity === props.session.identity) rt.setHand(false)
  else rt.sendControl({ type: 'lower-hand', target: identity })
}

function togglePanel(name) {
  panel.value = panel.value === name ? null : name
}
watch(panel, (p) => rt.setChatOpen(p === 'chat'))

async function leave() {
  await meeting.leave()
}
async function endForAll() {
  confirmEnd.value = false
  try {
    await endRoom(code)
  } catch (e) {
    toast(e.message, { type: 'error' })
  }
}

async function copyLink() {
  try {
    await navigator.clipboard.writeText(inviteLink(code))
    toast('Invite link copied')
  } catch {
    toast(inviteLink(code))
  }
}

// ---- Shortcut keyboard (PRD §4.2) ----
function onKey(e) {
  if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return
  const k = e.key.toLowerCase()
  if (k === 'd') {
    e.preventDefault()
    toggleMic()
  } else if (k === 'e') {
    e.preventDefault()
    toggleCam()
  }
}

function emitLeft(reason) {
  if (leftEmitted || disposed) return
  leftEmitted = true
  if (!isUnloading()) playLeave() // suara saat kita sendiri meninggalkan room
  emit('left', reason)
}

watch(meeting.state, (s) => {
  if (s === 'disconnected') emitLeft(meeting.disconnectReason.value)
})

let removeUnlock = null
onMounted(async () => {
  window.addEventListener('keydown', onKey)
  removeUnlock = unlockOnFirstGesture()
  const { url, token, prefs } = props.session
  try {
    const mediaErrors = await meeting.connect({ url, token, ...prefs })
    if (mediaErrors.length) toast('Some devices (camera/microphone) could not be accessed', { type: 'error' })
  } catch (e) {
    console.error(e)
    toast('Could not connect to the media server. Please try again.', { type: 'error' })
    emitLeft(DisconnectReason.UNKNOWN_REASON)
    return
  }
  if (disposed) return meeting.leave()
  rt.join()
  breakout.refresh(3)
})

onBeforeUnmount(() => {
  disposed = true
  collab.dispose()
  breakout.dispose()
  document.documentElement.style.removeProperty('--toast-top')
  clearTimeout(previewTimer)
  setAutoPip(false)
  pip.close()
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('pointerdown', removeUnlock)
  window.removeEventListener('keydown', removeUnlock)
  meeting.leave()
  rt.leave()
})
</script>

<template>
  <div class="fixed inset-0 flex flex-col bg-ink text-white">
    <!-- Top bar -->
    <div class="flex items-center justify-between gap-3 px-3 pt-[max(0.5rem,env(safe-area-inset-top))] sm:px-5">
      <div class="flex min-w-0 items-center gap-2 py-2">
        <img src="/favicon.svg" alt="" class="size-6 shrink-0" />
        <span class="truncate text-sm font-medium md:hidden">{{ room.title }}</span>
        <button class="hidden items-center gap-1.5 rounded-full px-2 py-1 font-mono text-xs text-slate-300 hover:bg-white/10 sm:flex" title="Copy invite link" @click="copyLink">
          {{ code }} <Icon name="copy" :size="13" />
        </button>
      </div>
      <div class="flex items-center gap-2 text-xs">
        <!-- Indikator untuk diri sendiri: tetap terlihat walau stage menampilkan pin/peserta lain -->
        <div
          v-if="meeting.sharing.value"
          class="flex items-center gap-2 rounded-full bg-red-600/20 py-1 pl-3 pr-1 text-red-200 ring-1 ring-red-500/40"
          role="status"
        >
          <span class="relative flex size-2">
            <span class="absolute inline-flex size-full animate-ping rounded-full bg-red-400 opacity-75" />
            <span class="relative inline-flex size-2 rounded-full bg-red-500" />
          </span>
          <Icon name="screen" :size="14" class="shrink-0" />
          <span class="whitespace-nowrap font-medium">You're presenting</span>
          <button class="rounded-full bg-red-600 px-2.5 py-0.5 font-medium text-white hover:bg-red-500" @click="meeting.stopScreenShare()">Stop</button>
        </div>
        <span v-if="meeting.state.value === 'reconnecting'" class="flex items-center gap-1.5 rounded-full bg-amber-500/20 px-3 py-1 text-amber-300"><Spinner :size="13" />Reconnecting…</span>
        <span v-if="meeting.state.value === 'connecting'" class="flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-slate-300"><Spinner :size="13" />Connecting…</span>
        <button class="rounded-full p-2 text-slate-300 hover:bg-white/10 sm:hidden" title="Copy link" @click="copyLink"><Icon name="link" :size="18" /></button>
      </div>
    </div>

    <!-- Banner autoplay audio diblokir (Safari/iOS) -->
    <button
      v-if="!meeting.canPlayAudio.value"
      class="mx-auto mt-1 flex items-center gap-2 rounded-full bg-brand-400 px-4 py-2 text-sm font-medium text-ink"
      @click="meeting.startAudio()"
    >
      <Icon name="volume" :size="16" /> Click to enable audio
    </button>

    <!-- Breakout room -->
    <div v-if="showBreakoutBar" class="mx-auto mt-1 flex max-w-[calc(100%-1rem)] items-center gap-3 rounded-full bg-brand-400/15 py-1 pl-4 pr-1 text-sm text-brand-100 ring-1 ring-brand-400/40" role="status">
      <Icon name="grid" :size="15" class="shrink-0" />
      <span class="min-w-0 truncate">{{ breakoutRoom?.name || 'Breakout rooms are open' }}</span>
      <span v-if="breakout.secondsLeft.value !== null" class="shrink-0 font-mono text-xs" title="Time left">{{ formatCountdown(breakout.secondsLeft.value) }}</span>
      <button v-if="breakoutRoom" class="flex shrink-0 items-center gap-1.5 rounded-full bg-brand-400 px-3 py-1 text-xs font-medium text-ink hover:bg-brand-400/90 disabled:opacity-50" :disabled="moving || breakout.busy.value" @click="moveTo(0)">Main room</button>
      <button v-else-if="assignedRoom" class="max-w-40 shrink-0 truncate rounded-full bg-brand-400 px-3 py-1 text-xs font-medium text-ink hover:bg-brand-400/90 disabled:opacity-50" :disabled="moving || breakout.busy.value" @click="moveTo(assignedRoom.n)">Join {{ assignedRoom.name }}</button>
      <button v-if="isHost && panel !== 'breakout'" class="shrink-0 rounded-full px-3 py-1 text-xs font-medium ring-1 ring-brand-400/50 hover:bg-white/10" @click="panel = 'breakout'">Manage</button>
    </div>
    <div v-if="announcement" class="mx-auto mt-2 flex max-w-[min(36rem,calc(100%-1rem))] items-start gap-3 rounded-xl bg-slate-800 px-4 py-2.5 text-sm ring-1 ring-white/15" role="alert">
      <p class="min-w-0 break-words"><b class="text-brand-400">{{ announcement.from }} to all rooms:</b> {{ announcement.text }}</p>
      <button class="-mr-1 shrink-0 rounded-full p-0.5 text-slate-400 hover:bg-white/10 hover:text-white" aria-label="Dismiss" @click="announcement = null"><Icon name="x" :size="16" /></button>
    </div>

    <!-- Main -->
    <div class="relative flex min-h-0 flex-1 gap-3 px-2 py-2 sm:px-4">
      <div class="relative min-w-0 flex-1">
        <Whiteboard
          v-if="wbOpen"
          :version="collab.wbVersion.value"
          :strokes="collab.strokeList"
          :is-host="isHost"
          @draw="collab.drawStroke"
          @undo="collab.undoStroke"
          @clear="collab.clearBoard"
          @close="closeWhiteboard"
        />
        <StageView
          v-else-if="stageItem"
          :main="stageItem"
          :participants="meeting.participants.value"
          :extra-screens="extraScreens"
          :pip-open="!!pip.pipWindow.value"
          :pip-supported="pip.supported"
          :hide-strip="layout === 'spotlight'"
          @stop-share="meeting.stopScreenShare()"
          @open-pip="openSharePip"
          @close-pip="pip.close()"
        />
        <VideoGrid v-else :participants="meeting.participants.value" :screens="layout === 'tiled' ? meeting.screenShares.value : []" />
        <ReactionsLayer :reactions="rt.reactions.value" />
      </div>

      <aside
        v-if="panel"
        class="absolute inset-0 z-40 overflow-hidden bg-slate-900 md:static md:z-auto md:w-80 md:shrink-0 md:rounded-2xl md:ring-1 md:ring-white/10 lg:w-96"
      >
        <ChatPanel
          v-if="panel === 'chat'"
          :messages="rt.messages.value"
          :my-identity="session.identity"
          :my-name="myName"
          :pinned="collab.pin.value"
          :can-pin="isHost"
          @send="rt.sendMessage"
          @pin="collab.pinMessage"
          @unpin="collab.unpin"
          @close="panel = null"
        />
        <ActivitiesPanel
          v-else-if="panel === 'activities'"
          v-model:tab="activitiesTab"
          :collab="collab"
          :my-identity="session.identity"
          :is-host="isHost"
          :whiteboard-open="wbOpen"
          @toggle-whiteboard="toggleWhiteboard"
          @close="panel = null"
        />
        <BreakoutPanel v-else-if="panel === 'breakout'" :breakout="breakout" :participants="meeting.participants.value" :current-room="currentRoom" @close="panel = null" />
        <ParticipantsPanel
          v-else
          :participants="meeting.participants.value"
          :hand-queue="rt.handQueue.value"
          @close="panel = null"
          @mute-all="moderate('mute_all')"
          @lower-hand="lowerHand"
        />
      </aside>
    </div>

    <ControlBar
      :mic-on="meeting.micOn.value"
      :cam-on="meeting.camOn.value"
      :sharing="meeting.sharing.value"
      :hand-raised="!!rt.myHand.value"
      :chat-open="panel === 'chat'"
      :people-open="panel === 'people'"
      :activities-open="panel === 'activities'"
      :activity-badge="activityBadge"
      :unread="rt.unread.value"
      :chat-preview="chatPreview"
      :count="meeting.participants.value.length"
      :is-host="isHost"
      :title="room.title"
      @toggle-mic="toggleMic"
      @toggle-cam="toggleCam"
      @toggle-share="toggleShare"
      @toggle-hand="toggleHand"
      @react="rt.sendReaction"
      @toggle-chat="togglePanel('chat')"
      @dismiss-preview="hideChatPreview"
      @toggle-people="togglePanel('people')"
      @toggle-activities="togglePanel('activities')"
      :breakout-open="panel === 'breakout'"
      @toggle-breakout="togglePanel('breakout')"
      @settings="settingsOpen = true"
      @layout="layoutOpen = true"
      @pip="openPip()"
      :pip-supported="pip.supported"
      @mute-all="moderate('mute_all')"
      @leave="leave"
      @end-all="confirmEnd = true"
    />

    <Teleport v-if="pip.pipWindow.value" :to="pip.pipWindow.value.document.body">
      <PipView
        :participants="meeting.participants.value"
        :sharing="meeting.sharing.value"
        :title="room.title"
        :mic-on="meeting.micOn.value"
        :cam-on="meeting.camOn.value"
        @toggle-mic="toggleMic"
        @toggle-cam="toggleCam"
        @stop-share="meeting.stopScreenShare()"
        @back="backToCall"
        @leave="leave"
      />
    </Teleport>

    <SettingsModal v-if="settingsOpen && meeting.room.value" :room="meeting.room.value" :switch-device="meeting.switchDevice" :set-background="meeting.setBackground" @close="settingsOpen = false" />

    <div v-if="moving" class="absolute inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-ink/90" role="status"><Spinner :size="36" class="text-brand-400" /><p>Switching rooms…</p></div>

    <LayoutModal v-if="layoutOpen" v-model="layout" @close="layoutOpen = false" />

    <Modal v-if="takeover" title="Take over the presentation?" dark @close="takeover = null">
      <p class="text-sm text-slate-300">
        <b>{{ takeover.name || takeover.identity }}</b> is presenting. If you continue, their presentation will be stopped.
      </p>
      <div class="mt-6 flex justify-end gap-2">
        <button class="btn text-slate-200 hover:bg-white/10" @click="takeover = null">Cancel</button>
        <button class="btn bg-brand-400 text-ink hover:bg-brand-400/90" @click="startShare(takeover)">Take over</button>
      </div>
    </Modal>

    <Modal v-if="confirmEnd" title="End the call for everyone?" dark @close="confirmEnd = false">
      <p class="text-sm text-slate-300">Everyone will be removed and the chat will be cleared. The room link stays valid and can be used again anytime.</p>
      <div class="mt-6 flex justify-end gap-2">
        <button class="btn text-slate-200 hover:bg-white/10" @click="confirmEnd = false">Cancel</button>
        <button class="btn bg-red-600 text-white hover:bg-red-500" @click="endForAll">End call</button>
      </div>
    </Modal>
  </div>
</template>
