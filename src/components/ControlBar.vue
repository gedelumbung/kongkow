<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { REACTION_EMOJIS } from '../composables/useRoomRealtime'
import Icon from './Icon.vue'
import { soundsEnabled, previewSound } from '../lib/sounds'

const props = defineProps({
  micOn: Boolean,
  camOn: Boolean,
  sharing: Boolean,
  handRaised: Boolean,
  chatOpen: Boolean,
  peopleOpen: Boolean,
  activitiesOpen: Boolean,
  activityBadge: Boolean,
  unread: Number,
  chatPreview: { type: Object, default: null }, // { id, name, text } pesan terbaru saat chat tertutup
  count: Number,
  isHost: Boolean,
  title: String,
  breakoutOpen: Boolean,
  pipSupported: Boolean,
})
const emit = defineEmits([
  'toggle-mic', 'toggle-cam', 'toggle-share', 'toggle-hand', 'react',
  'toggle-chat', 'toggle-people', 'settings', 'leave', 'end-all', 'mute-all', 'dismiss-preview', 'layout', 'pip', 'toggle-activities', 'toggle-breakout',
])

const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)
const mod = isMac ? '⌘' : 'Ctrl'
const canShare = !!navigator.mediaDevices?.getDisplayMedia
const open = ref(null) // 'react' | 'more' | 'leave'
const clock = ref('')
let timer

const tick = () => (clock.value = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }))
const closeAll = () => (open.value = null)
onMounted(() => {
  tick()
  timer = setInterval(tick, 15_000)
  document.addEventListener('click', closeAll)
})
onBeforeUnmount(() => {
  clearInterval(timer)
  document.removeEventListener('click', closeAll)
})
function toggleSounds() {
  soundsEnabled.value = !soundsEnabled.value
  if (soundsEnabled.value) previewSound()
}
const toggle = (name) => (open.value = open.value === name ? null : name)
const fire = (event, ...args) => {
  open.value = null
  emit(event, ...args)
}
</script>

<template>
  <div class="flex items-center justify-between gap-2 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 sm:px-5">
    <div class="hidden min-w-0 flex-1 items-center gap-3 text-sm text-slate-200 md:flex">
      <span>{{ clock }}</span>
      <span class="h-4 w-px bg-white/20" />
      <span class="truncate">{{ title }}</span>
    </div>

    <div class="flex flex-1 items-center justify-center gap-2 sm:gap-3 md:flex-none" @click.stop>
      <button class="ctrl" :class="!micOn && 'ctrl-off'" :title="`Turn ${micOn ? 'off' : 'on'} microphone (${mod}+D)`" @click="emit('toggle-mic')">
        <Icon :name="micOn ? 'mic' : 'mic-off'" />
      </button>
      <button class="ctrl" :class="!camOn && 'ctrl-off'" :title="`Turn ${camOn ? 'off' : 'on'} camera (${mod}+E)`" @click="emit('toggle-cam')">
        <Icon :name="camOn ? 'video' : 'video-off'" />
      </button>
      <button v-if="canShare" class="ctrl hidden sm:inline-flex" :class="sharing && 'ctrl-active'" :title="sharing ? 'Stop presenting' : 'Present your screen'" @click="emit('toggle-share')">
        <Icon :name="sharing ? 'screen-off' : 'screen'" />
      </button>

      <div class="relative hidden sm:block">
        <button class="ctrl" :class="open === 'react' && 'ctrl-active'" title="Send a reaction" @click="toggle('react')">
          <Icon name="smile" />
        </button>
        <div v-if="open === 'react'" class="absolute bottom-full left-1/2 mb-3 flex -translate-x-1/2 gap-1 rounded-full bg-slate-800 p-1.5 shadow-xl ring-1 ring-white/10">
          <button v-for="e in REACTION_EMOJIS" :key="e" class="size-10 rounded-full text-2xl transition hover:scale-125 hover:bg-white/10" @click="emit('react', e)">{{ e }}</button>
        </div>
      </div>

      <button class="ctrl hidden sm:inline-flex" :class="handRaised && 'ctrl-active'" :title="handRaised ? 'Lower hand' : 'Raise hand'" @click="emit('toggle-hand')">
        <Icon name="hand" />
      </button>

      <div class="relative">
        <button class="ctrl" title="More options" @click="toggle('more')"><Icon name="more" /></button>
        <div v-if="open === 'more'" class="menu bottom-full left-1/2 mb-3 -translate-x-1/2">
          <div class="flex justify-between gap-1 px-2 py-1 sm:hidden">
            <button v-for="e in REACTION_EMOJIS" :key="e" class="size-9 rounded-full text-xl hover:bg-white/10" @click="fire('react', e)">{{ e }}</button>
          </div>
          <button class="menu-item sm:hidden" @click="fire('toggle-hand')"><Icon name="hand" :size="18" /> {{ handRaised ? 'Lower hand' : 'Raise hand' }}</button>
          <button v-if="canShare" class="menu-item sm:hidden" @click="fire('toggle-share')"><Icon name="screen" :size="18" /> {{ sharing ? 'Stop presenting' : 'Present your screen' }}</button>
          <button class="menu-item md:hidden" @click="fire('toggle-people')"><Icon name="users" :size="18" /> People ({{ count }})</button>
          <button class="menu-item md:hidden" @click="fire('toggle-activities')">
            <Icon name="shapes" :size="18" /> Activities <span v-if="activityBadge" class="size-2 rounded-full bg-brand-400" />
          </button>
          <button v-if="isHost" class="menu-item" @click="fire('mute-all')"><Icon name="mic-off" :size="18" /> Mute everyone</button>
          <button v-if="isHost" class="menu-item" :class="breakoutOpen && 'text-brand-400'" @click="fire('toggle-breakout')"><Icon name="grid" :size="18" /> Breakout rooms</button>
          <button class="menu-item" @click="fire('layout')"><Icon name="layout" :size="18" /> Change layout</button>
          <button v-if="pipSupported" class="menu-item" @click="fire('pip')"><Icon name="pip" :size="18" /> Picture-in-picture</button>
          <button class="menu-item" @click="fire('settings')"><Icon name="settings" :size="18" /> Settings &amp; background</button>
          <button class="menu-item" @click="toggleSounds">
            <Icon :name="soundsEnabled ? 'volume' : 'volume-off'" :size="18" /> Notification sounds: {{ soundsEnabled ? 'On' : 'Off' }}
          </button>
        </div>
      </div>

      <div class="relative">
        <button class="ctrl ctrl-off w-14 sm:w-16" title="Leave call" @click="isHost ? toggle('leave') : emit('leave')">
          <Icon name="phone" />
        </button>
        <div v-if="open === 'leave'" class="menu bottom-full right-0 mb-3 sm:left-1/2 sm:right-auto sm:-translate-x-1/2">
          <button class="menu-item" @click="fire('leave')"><Icon name="logout" :size="18" /> Leave call</button>
          <button class="menu-item text-red-300" @click="fire('end-all')"><Icon name="phone" :size="18" /> End call for everyone</button>
        </div>
      </div>
    </div>

    <div class="flex items-center justify-end gap-1 md:flex-1">
      <button
        class="relative hidden size-11 items-center justify-center rounded-full text-white hover:bg-white/10 md:inline-flex"
        :class="activitiesOpen && 'bg-white/15 text-brand-400'"
        title="Activities: polls, Q&A, whiteboard"
        @click="emit('toggle-activities')"
      >
        <Icon name="shapes" />
        <span v-if="activityBadge" class="absolute right-1.5 top-1.5 size-2.5 rounded-full bg-brand-400 ring-2 ring-ink" />
      </button>
      <button
        class="relative hidden size-11 items-center justify-center rounded-full text-white hover:bg-white/10 md:inline-flex"
        :class="peopleOpen && 'bg-white/15 text-brand-400'"
        title="People"
        @click="emit('toggle-people')"
      >
        <Icon name="users" />
        <span class="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-slate-600 px-1 text-center text-[11px] leading-5">{{ count }}</span>
      </button>
      <div class="relative">
      <Transition
        enter-from-class="translate-y-2 opacity-0"
        enter-active-class="transition duration-200"
        leave-active-class="transition duration-200"
        leave-to-class="translate-y-2 opacity-0"
      >
        <div
          v-if="chatPreview && !chatOpen"
          :key="chatPreview.id"
          class="absolute bottom-full right-0 z-40 mb-3 w-64 max-w-[calc(100vw-1.5rem)] cursor-pointer rounded-xl bg-slate-800 px-3 py-2 text-left text-sm shadow-xl ring-1 ring-white/10 hover:bg-slate-700"
          role="status"
          @click="emit('toggle-chat')"
        >
          <div class="flex items-center gap-2">
            <span class="min-w-0 flex-1 truncate text-xs font-semibold text-brand-400">{{ chatPreview.name }}</span>
            <button class="-mr-1 rounded-full p-0.5 text-slate-400 hover:bg-white/10 hover:text-white" title="Dismiss" @click.stop="emit('dismiss-preview')">
              <Icon name="x" :size="14" />
            </button>
          </div>
          <p class="line-clamp-2 break-words text-slate-100">{{ chatPreview.text }}</p>
          <span class="absolute -bottom-1.5 right-4 size-3 rotate-45 bg-inherit" />
        </div>
      </Transition>
      <button
        class="relative inline-flex size-11 items-center justify-center rounded-full text-white hover:bg-white/10"
        :class="chatOpen && 'bg-white/15 text-brand-400'"
        title="Chat"
        @click="emit('toggle-chat')"
      >
        <Icon name="chat" />
        <span v-if="unread" class="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-brand-400 px-1 text-center text-[11px] font-semibold leading-5 text-ink">
          {{ unread > 99 ? '99+' : unread }}
        </span>
      </button>
      </div>
    </div>
  </div>
</template>
