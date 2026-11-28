<script setup>
import { computed, inject, ref } from 'vue'
import { Track } from 'livekit-client'
import { initials, avatarColor, qualityInfo, isHostParticipant } from '../lib/participant'
import Icon from './Icon.vue'
import VideoTrack from './VideoTrack.vue'

const props = defineProps({
  participant: { type: Object, required: true },
  source: { type: String, default: 'camera' }, // camera | screen
  compact: Boolean,
  fit: { type: String, default: null },
})
const ctx = inject('meeting')
const menuOpen = ref(false)

const p = computed(() => props.participant)
const isScreen = computed(() => props.source === 'screen')

const videoTrack = computed(() => {
  ctx.version.value
  const pub = p.value.getTrackPublication(isScreen.value ? Track.Source.ScreenShare : Track.Source.Camera)
  return pub && !pub.isMuted && pub.track ? pub.track : null
})
const micMuted = computed(() => {
  ctx.version.value
  const pub = p.value.getTrackPublication(Track.Source.Microphone)
  return !pub || pub.isMuted
})
const speaking = computed(() => {
  ctx.version.value
  return !isScreen.value && p.value.isSpeaking && !micMuted.value
})
const quality = computed(() => {
  ctx.version.value
  return qualityInfo(p.value.connectionQuality)
})
const name = computed(() => {
  ctx.version.value
  return p.value.name || p.value.identity
})
const isHost = computed(() => {
  ctx.version.value
  return isHostParticipant(p.value)
})
const hand = computed(() => ctx.handOrder.value.get(p.value.identity) || null)
const isPinned = computed(
  () => ctx.pinned.value?.identity === p.value.identity && ctx.pinned.value?.kind === props.source,
)
const label = computed(() => {
  const base = p.value.isLocal ? `${name.value} (You)` : name.value
  return isScreen.value ? `${base} — presentation` : base
})

function act(action) {
  menuOpen.value = false
  ctx.moderate(action, p.value.identity, name.value)
}
</script>

<template>
  <div
    class="group relative h-full w-full overflow-hidden rounded-xl bg-slate-800 ring-inset transition-shadow"
    :class="speaking ? 'ring-[3px] ring-brand-400' : 'ring-0'"
    @mouseleave="menuOpen = false"
  >
    <VideoTrack
      v-if="videoTrack"
      :track="videoTrack"
      :mirror="p.isLocal && !isScreen"
      :fit="fit || (isScreen ? 'contain' : 'cover')"
    />
    <div v-else class="absolute inset-0 flex items-center justify-center">
      <div
        class="flex items-center justify-center rounded-full font-medium text-white transition-transform"
        :class="[compact ? 'size-10 text-sm' : 'size-[clamp(3rem,22%,6rem)] text-[clamp(1rem,3vw,2rem)]', speaking && 'scale-105']"
        :style="{ backgroundColor: avatarColor(p.identity) }"
      >
        {{ initials(name) }}
      </div>
    </div>

    <!-- Raise hand -->
    <div
      v-if="hand && !isScreen"
      class="absolute left-2 top-2 flex items-center gap-1 rounded-full bg-amber-400 px-2 py-0.5 text-xs font-semibold text-amber-950 shadow"
      :title="`Hand raised (queue #${hand})`"
    >
      <span class="hand-wave inline-block">✋</span>{{ hand }}
    </div>

    <!-- Network quality -->
    <div
      v-if="!compact && !isScreen"
      class="absolute right-2 top-2 flex h-4 items-end gap-0.5 rounded bg-black/40 px-1 py-0.5"
      :class="quality.color"
      :title="`Network: ${quality.label}`"
    >
      <span v-for="i in 3" :key="i" class="w-1 rounded-sm" :class="quality.bars >= i ? 'bg-current' : 'bg-white/25'" :style="{ height: `${i * 33}%` }" />
    </div>

    <!-- Name -->
    <div class="absolute inset-x-2 bottom-2 flex items-center gap-1.5">
      <span
        v-if="micMuted && !isScreen"
        class="flex size-6 shrink-0 items-center justify-center rounded-full bg-black/50 text-white"
        title="Microphone off"
      >
        <Icon name="mic-off" :size="13" />
      </span>
      <span class="flex min-w-0 items-center gap-1 truncate rounded bg-black/40 px-1.5 py-0.5 text-xs text-white" :class="compact && 'text-[11px]'">
        <Icon v-if="isHost && !isScreen" name="crown" :size="12" class="shrink-0 text-amber-300" />
        <span class="truncate">{{ label }}</span>
      </span>
    </div>

    <!-- Hover actions -->
    <div class="absolute right-2 top-8 flex flex-col gap-1 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100" :class="compact && 'top-2'">
      <button
        class="flex size-8 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80"
        :class="isPinned && 'bg-brand-600 hover:bg-brand-700'"
        :title="isPinned ? 'Unpin' : 'Pin to main stage'"
        @click="ctx.togglePin(p.identity, source)"
      >
        <Icon name="pin" :size="15" />
      </button>
      <div v-if="ctx.isHost && !p.isLocal" class="relative">
        <button class="flex size-8 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80" title="Host controls" @click="menuOpen = !menuOpen">
          <Icon name="more" :size="15" />
        </button>
        <div v-if="menuOpen" class="menu right-0 top-9">
          <button v-if="!micMuted" class="menu-item" @click="act('mute')"><Icon name="mic-off" :size="16" /> Mute</button>
          <button class="menu-item" @click="act('stop_share')"><Icon name="screen-off" :size="16" /> Stop presenting</button>
          <button class="menu-item text-red-300" @click="act('kick')"><Icon name="user-x" :size="16" /> Remove</button>
        </div>
      </div>
    </div>
  </div>
</template>
