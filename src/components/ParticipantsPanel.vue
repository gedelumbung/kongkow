<script setup>
import { ref, computed, inject } from 'vue'
import { Track } from 'livekit-client'
import { initials, avatarColor, isHostParticipant } from '../lib/participant'
import Icon from './Icon.vue'

const props = defineProps({
  participants: { type: Array, required: true },
  handQueue: { type: Array, required: true },
})
const emit = defineEmits(['close', 'mute-all', 'lower-hand'])
const ctx = inject('meeting')
const q = ref('')
const menuFor = ref(null)

const rows = computed(() => {
  ctx.version.value
  const order = ctx.handOrder.value
  return props.participants
    .map((p) => {
      const mic = p.getTrackPublication(Track.Source.Microphone)
      const cam = p.getTrackPublication(Track.Source.Camera)
      const screen = p.getTrackPublication(Track.Source.ScreenShare)
      return {
        p,
        identity: p.identity,
        name: p.name || p.identity,
        isLocal: p.isLocal,
        isHost: isHostParticipant(p),
        micOn: !!mic && !mic.isMuted,
        camOn: !!cam && !cam.isMuted,
        sharing: !!screen && !screen.isMuted,
        hand: order.get(p.identity) || null,
      }
    })
    .filter((r) => r.name.toLowerCase().includes(q.value.trim().toLowerCase()))
    .sort((a, b) => b.isLocal - a.isLocal || b.isHost - a.isHost || (a.hand || 1e9) - (b.hand || 1e9) || a.name.localeCompare(b.name))
})

function act(action, r) {
  menuFor.value = null
  ctx.moderate(action, r.identity, r.name)
}
</script>

<template>
  <div class="flex h-full flex-col" @click="menuFor = null">
    <div class="flex items-center justify-between px-4 py-3">
      <h2 class="font-medium text-white">People ({{ participants.length }})</h2>
      <button class="rounded-full p-1.5 text-slate-300 hover:bg-white/10" aria-label="Close" @click="emit('close')"><Icon name="x" /></button>
    </div>

    <div class="space-y-2 px-4">
      <input v-model="q" class="input-dark" placeholder="Search for people" />
      <button v-if="ctx.isHost" class="btn w-full border border-white/15 py-2 text-slate-100 hover:bg-white/10" @click="emit('mute-all')">
        <Icon name="mic-off" :size="16" /> Mute all
      </button>
    </div>

    <div v-if="handQueue.length" class="mx-4 mt-4 rounded-xl bg-amber-400/10 p-3 ring-1 ring-amber-400/30">
      <p class="mb-2 text-xs font-semibold uppercase tracking-wide text-amber-300">Raised hands</p>
      <ol class="space-y-1.5">
        <li v-for="(h, i) in handQueue" :key="h.identity" class="flex items-center justify-between gap-2 text-sm text-slate-100">
          <span class="truncate"><span class="mr-1 text-amber-300">{{ i + 1 }}.</span> ✋ {{ h.name }}</span>
          <button v-if="ctx.isHost || h.identity === ctx.localIdentity" class="shrink-0 text-xs text-amber-300 hover:underline" @click="emit('lower-hand', h.identity)">Lower</button>
        </li>
      </ol>
    </div>

    <ul class="scrollbar-thin mt-3 flex-1 overflow-y-auto px-2 pb-3">
      <li v-for="r in rows" :key="r.identity" class="group relative flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-white/5">
        <div class="flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-medium text-white" :style="{ backgroundColor: avatarColor(r.identity) }">
          {{ initials(r.name) }}
        </div>
        <div class="min-w-0 flex-1">
          <p class="truncate text-sm text-slate-100">
            {{ r.name }}<span v-if="r.isLocal" class="text-slate-400"> (You)</span>
          </p>
          <p class="flex items-center gap-1 text-xs text-slate-400">
            <template v-if="r.isHost"><Icon name="crown" :size="11" class="text-amber-300" /> Host</template>
            <template v-if="r.sharing"><span v-if="r.isHost">·</span> Presenting</template>
          </p>
        </div>
        <span v-if="r.hand" class="text-sm" :title="`Queue #${r.hand}`">✋{{ r.hand }}</span>
        <Icon :name="r.camOn ? 'video' : 'video-off'" :size="16" :class="r.camOn ? 'text-slate-300' : 'text-slate-500'" />
        <Icon :name="r.micOn ? 'mic' : 'mic-off'" :size="16" :class="r.micOn ? 'text-slate-300' : 'text-red-400'" />
        <div v-if="ctx.isHost && !r.isLocal" class="relative" @click.stop>
          <button class="rounded-full p-1 text-slate-400 hover:bg-white/10 hover:text-white" title="Host controls" @click="menuFor = menuFor === r.identity ? null : r.identity">
            <Icon name="more" :size="16" />
          </button>
          <div v-if="menuFor === r.identity" class="menu right-0 top-8">
            <button class="menu-item" :disabled="!r.micOn" :class="!r.micOn && 'opacity-40'" @click="act('mute', r)"><Icon name="mic-off" :size="16" /> Mute</button>
            <button class="menu-item" :disabled="!r.sharing" :class="!r.sharing && 'opacity-40'" @click="act('stop_share', r)"><Icon name="screen-off" :size="16" /> Stop presenting</button>
            <button class="menu-item" @click="ctx.togglePin(r.identity, 'camera'); menuFor = null"><Icon name="pin" :size="16" /> Pin</button>
            <button class="menu-item text-red-300" @click="act('kick', r)"><Icon name="user-x" :size="16" /> Remove from call</button>
          </div>
        </div>
      </li>
    </ul>
  </div>
</template>
