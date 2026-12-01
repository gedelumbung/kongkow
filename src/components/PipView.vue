<script setup>
import { computed, inject } from 'vue'
import { initials, avatarColor } from '../lib/participant'
import ParticipantTile from './ParticipantTile.vue'
import Icon from './Icon.vue'

/**
 * Isi jendela Picture-in-Picture saat presenting: siapa yang sedang bicara + kontrol inti,
 * supaya presenter tetap bisa melihat peserta lain sambil bekerja di aplikasi/tab lain.
 */
const props = defineProps({
  participants: { type: Array, required: true },
  micOn: Boolean,
  camOn: Boolean,
})
const emit = defineEmits(['toggle-mic', 'toggle-cam', 'stop-share', 'back'])
const ctx = inject('meeting')
const MAX_TILES = 3

const me = computed(() => props.participants.find((p) => p.isLocal))
const myName = computed(() => {
  ctx.version.value
  return me.value?.name || me.value?.identity || 'You'
})

/** Peserta lain, yang terakhir bicara di atas; kalau sendirian, tampilkan kamera sendiri. */
const tiles = computed(() => {
  ctx.version.value
  const others = props.participants
    .filter((p) => !p.isLocal)
    .sort((a, b) => (ctx.lastSpoke.get(b.identity) || 0) - (ctx.lastSpoke.get(a.identity) || 0))
    .slice(0, MAX_TILES)
  return others.length ? others : me.value ? [me.value] : []
})
const hiddenCount = computed(() => Math.max(0, props.participants.length - 1 - MAX_TILES))
</script>

<template>
  <div class="flex h-full flex-col gap-2 p-2">
    <div class="flex items-center gap-2 rounded-lg bg-white/5 px-2 py-1.5">
      <span
        class="flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-medium"
        :style="{ backgroundColor: avatarColor(me?.identity || '') }"
      >
        {{ initials(myName) }}
      </span>
      <span class="relative flex size-2 shrink-0">
        <span class="absolute inline-flex size-full animate-ping rounded-full bg-red-400 opacity-75" />
        <span class="relative inline-flex size-2 rounded-full bg-red-500" />
      </span>
      <span class="min-w-0 flex-1 truncate text-sm">{{ myName }} (You, presenting)</span>
      <button class="rounded-full p-1.5 text-slate-300 hover:bg-white/10" title="Back to the call tab" @click="emit('back')">
        <Icon name="maximize" :size="15" />
      </button>
    </div>

    <div class="scrollbar-thin flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
      <div v-for="p in tiles" :key="p.identity" class="aspect-video w-full shrink-0" :class="tiles.length === 1 && 'my-auto'">
        <ParticipantTile :participant="p" compact />
      </div>
      <p v-if="hiddenCount" class="text-center text-xs text-slate-400">+{{ hiddenCount }} others</p>
    </div>

    <div class="flex items-center justify-center gap-2">
      <button class="ctrl size-10! sm:size-10!" :class="!micOn && 'ctrl-off'" :title="`Turn ${micOn ? 'off' : 'on'} microphone`" @click="emit('toggle-mic')">
        <Icon :name="micOn ? 'mic' : 'mic-off'" :size="18" />
      </button>
      <button class="ctrl size-10! sm:size-10!" :class="!camOn && 'ctrl-off'" :title="`Turn ${camOn ? 'off' : 'on'} camera`" @click="emit('toggle-cam')">
        <Icon :name="camOn ? 'video' : 'video-off'" :size="18" />
      </button>
      <button class="btn bg-red-600 px-4! py-2! text-white hover:bg-red-500" @click="emit('stop-share')">
        <Icon name="screen-off" :size="16" /> Stop
      </button>
    </div>
  </div>
</template>
