<script setup>
import { ref, computed, inject, onMounted, onBeforeUnmount, watch } from 'vue'
import { createSpeakerPager, bestGrid } from '../lib/speakerPager'
import ParticipantTile from './ParticipantTile.vue'
import Icon from './Icon.vue'

/** Adaptive Grid Layout (PRD §4.2): 1–25 tile per halaman, ukuran tile dihitung dari ruang yang tersedia. */
const props = defineProps({
  participants: { type: Array, required: true },
  screens: { type: Array, default: () => [] }, // layout Tiled: screen share tampil sebagai tile di depan
})
const ctx = inject('meeting')

const el = ref(null)
const size = ref({ w: 0, h: 0 })
const page = ref(0)
const GAP = 8
let ro

onMounted(() => {
  ro = new ResizeObserver(([entry]) => {
    const r = entry.contentRect
    size.value = { w: r.width, h: r.height }
  })
  ro.observe(el.value)
})
onBeforeUnmount(() => ro?.disconnect())

const pageSize = computed(() => (size.value.w < 640 ? 6 : size.value.w < 1024 ? 12 : 25))
const pager = createSpeakerPager()

const ordered = computed(() => {
  ctx.version.value
  return pager(props.participants, pageSize.value, ctx.lastSpoke)
})
const items = computed(() => [
  ...props.screens.map((s) => ({ key: `screen:${s.participant.identity}`, participant: s.participant, source: 'screen' })),
  ...ordered.value.map((p) => ({ key: p.identity, participant: p, source: 'camera' })),
])
const pages = computed(() => Math.max(1, Math.ceil(items.value.length / pageSize.value)))
watch(pages, (n) => {
  if (page.value > n - 1) page.value = n - 1
})
const visible = computed(() => items.value.slice(page.value * pageSize.value, (page.value + 1) * pageSize.value))

const grid = computed(() => {
  const portrait = size.value.h > size.value.w * 1.2
  return bestGrid(visible.value.length, size.value.w, size.value.h, GAP, portrait ? 3 / 4 : 16 / 9)
})
</script>

<template>
  <div class="relative h-full w-full">
    <div ref="el" class="absolute inset-0 flex flex-wrap content-center items-center justify-center" :style="{ gap: `${GAP}px` }">
      <div
        v-for="it in visible"
        :key="it.key"
        :style="{ width: `${grid.tileW}px`, height: `${grid.tileH}px` }"
        class="transition-[width,height] duration-300"
      >
        <ParticipantTile :participant="it.participant" :source="it.source" />
      </div>
    </div>

    <template v-if="pages > 1">
      <button
        class="absolute left-1 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-slate-700/90 text-white shadow disabled:opacity-30"
        :disabled="page === 0"
        aria-label="Previous page"
        @click="page--"
      >
        <Icon name="chevron-left" />
      </button>
      <button
        class="absolute right-1 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-slate-700/90 text-white shadow disabled:opacity-30"
        :disabled="page >= pages - 1"
        aria-label="Next page"
        @click="page++"
      >
        <Icon name="chevron-right" />
      </button>
      <div class="absolute bottom-0 left-1/2 -translate-x-1/2 rounded-full bg-black/50 px-3 py-0.5 text-xs text-white">
        {{ page + 1 }} / {{ pages }}
      </div>
    </template>
  </div>
</template>
