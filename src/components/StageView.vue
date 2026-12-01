<script setup>
import { ref, computed, inject, watch, onMounted, onBeforeUnmount } from 'vue'
import ParticipantTile from './ParticipantTile.vue'
import Icon from './Icon.vue'

/**
 * Spotlight / Stage View (PRD §4.3): area utama ±80% + strip thumbnail ±20%
 * (kanan di desktop, bawah di mobile), dengan Full Screen & Pin.
 */
const props = defineProps({
  main: { type: Object, required: true }, // { kind: 'screen'|'camera', participant }
  participants: { type: Array, required: true },
  extraScreens: { type: Array, default: () => [] }, // screen share lain selain main
  pipOpen: Boolean,
  pipSupported: Boolean,
  hideStrip: Boolean, // layout Spotlight: hanya stage utama
})
const emit = defineEmits(['stop-share', 'open-pip', 'close-pip'])
const ctx = inject('meeting')

const stageEl = ref(null)
const isFullscreen = ref(false)
const onFsChange = () => (isFullscreen.value = !!(document.fullscreenElement || document.webkitFullscreenElement))
onMounted(() => {
  document.addEventListener('fullscreenchange', onFsChange)
  document.addEventListener('webkitfullscreenchange', onFsChange)
})
onBeforeUnmount(() => {
  document.removeEventListener('fullscreenchange', onFsChange)
  document.removeEventListener('webkitfullscreenchange', onFsChange)
})

function toggleFullscreen() {
  if (isFullscreen.value) {
    ;(document.exitFullscreen || document.webkitExitFullscreen)?.call(document)
    return
  }
  const node = stageEl.value
  const req = node.requestFullscreen || node.webkitRequestFullscreen
  if (req) req.call(node)
  else node.querySelector('video')?.webkitEnterFullscreen?.() // iOS Safari
}

const presenterName = computed(() => {
  ctx.version.value
  return props.main.participant.name || props.main.participant.identity
})
const localPresenting = computed(() => props.main.kind === 'screen' && props.main.participant.isLocal)
// Preview layar sendiri disamarkan dulu (hindari efek cermin tak berujung), kecuali diminta.
const showOwnScreen = ref(false)
watch(localPresenting, (v) => {
  if (!v) showOwnScreen.value = false
})
const isPinned = computed(() => !!ctx.pinned.value)
</script>

<template>
  <div class="flex h-full w-full flex-col gap-2 lg:flex-row">
    <!-- Stage (80%) -->
    <div ref="stageEl" class="relative min-h-0 flex-1 overflow-hidden rounded-xl bg-black lg:basis-4/5">
      <ParticipantTile :participant="main.participant" :source="main.kind" fit="contain" />

      <!-- Presenter melihat layarnya sendiri: overlay seperti Meet -->
      <div
        v-if="localPresenting && (pipOpen || !showOwnScreen)"
        class="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-slate-100"
        :class="pipOpen ? 'bg-ink' : 'bg-ink/80 backdrop-blur-sm'"
      >
        <template v-if="pipOpen">
          <Icon name="screen" :size="48" class="text-brand-400" />
          <p class="text-xl">Picture-in-picture is open because you're presenting</p>
          <p class="text-sm text-slate-400">You can keep an eye on everyone in the call while you work in another window.</p>
          <button class="btn mt-2 text-brand-400 hover:bg-white/10" @click="emit('close-pip')">Bring the call back here</button>
        </template>
        <template v-else>
          <p class="text-xl">You are presenting</p>
          <p class="max-w-md text-sm text-slate-300">
            To avoid an infinity mirror, don't share your entire screen or browser window. Share just a tab or a different window instead.
          </p>
          <div class="mt-3 flex flex-wrap justify-center gap-2">
            <button class="btn border border-white/30 text-slate-100 hover:bg-white/10" @click="showOwnScreen = true">Show my screen anyway</button>
            <button class="btn bg-brand-400 text-ink hover:bg-brand-400/90" @click="emit('stop-share')">Stop presenting</button>
          </div>
          <button v-if="pipSupported" class="btn mt-1 text-brand-400 hover:bg-white/10" @click="emit('open-pip')">
            <Icon name="minimize" :size="16" /> Open picture-in-picture
          </button>
        </template>
      </div>

      <div class="absolute left-3 top-3 flex items-center gap-2">
        <span v-if="main.kind === 'screen' && !(localPresenting && (pipOpen || !showOwnScreen))" class="rounded-full bg-black/60 px-3 py-1 text-xs text-white">
          {{ main.participant.isLocal ? 'You are' : `${presenterName} is` }} presenting
        </span>
        <button
          v-if="localPresenting && showOwnScreen && !pipOpen"
          class="rounded-full bg-black/60 px-3 py-1 text-xs text-white hover:bg-black/80"
          @click="showOwnScreen = false"
        >
          Hide preview
        </button>
        <button
          v-if="isPinned"
          class="flex items-center gap-1 rounded-full bg-brand-600 px-3 py-1 text-xs text-white hover:bg-brand-700"
          title="Unpin"
          @click="ctx.togglePin(null)"
        >
          <Icon name="pin" :size="12" /> Pinned · unpin
        </button>
      </div>
      <button
        class="absolute bottom-3 right-3 flex size-9 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80"
        :title="isFullscreen ? 'Exit full screen' : 'Full screen'"
        @click="toggleFullscreen"
      >
        <Icon :name="isFullscreen ? 'minimize' : 'maximize'" :size="18" />
      </button>
    </div>

    <!-- Thumbnail strip (20%) -->
    <div v-if="!hideStrip" class="scrollbar-thin flex h-24 shrink-0 gap-2 overflow-x-auto sm:h-28 lg:h-auto lg:w-1/5 lg:min-w-52 lg:max-w-80 lg:flex-col lg:overflow-y-auto lg:overflow-x-hidden">
      <div v-for="s in extraScreens" :key="`screen:${s.participant.identity}`" class="aspect-video h-full shrink-0 lg:h-auto lg:w-full">
        <ParticipantTile :participant="s.participant" source="screen" compact />
      </div>
      <div v-for="p in participants" :key="p.identity" class="aspect-video h-full shrink-0 lg:h-auto lg:w-full">
        <ParticipantTile :participant="p" compact />
      </div>
    </div>
  </div>
</template>
