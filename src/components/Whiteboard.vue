<script setup>
import { ref, watch, onMounted, onBeforeUnmount } from 'vue'
import Icon from './Icon.vue'

/**
 * Whiteboard bersama. Papan 16:9, koordinat dinormalisasi ke 0..10000 agar sama di semua layar;
 * tebal garis relatif terhadap lebar papan. Goresan sendiri digambar langsung (tanpa menunggu
 * state), dikirim live tiap ~100 ms dan final saat jari/mouse diangkat.
 */
const props = defineProps({
  version: { type: Number, required: true },
  strokes: { type: Function, required: true },
  isHost: Boolean,
})
const emit = defineEmits(['draw', 'undo', 'clear', 'close'])

const COLORS = ['#0f172a', '#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#a855f7']
const SIZES = [
  { id: 2, label: 'Thin' },
  { id: 5, label: 'Medium' },
  { id: 12, label: 'Thick' },
]
const SCALE = 10000
const MAX_PTS = 4000 // nilai (x,y berpasangan) per goresan sebelum dipecah
const LIVE_MS = 100

const color = ref(COLORS[0])
const size = ref(5)
const confirmClear = ref(false)
const wrap = ref(null)
const canvas = ref(null)
const board = ref({ w: 0, h: 0 })
let ctx = null
let current = null
let lastLive = 0
let ro

function fit() {
  const r = wrap.value.getBoundingClientRect()
  const w = Math.min(r.width, (r.height * 16) / 9)
  board.value = { w: Math.floor(w), h: Math.floor((w * 9) / 16) }
  const dpr = window.devicePixelRatio || 1
  canvas.value.width = board.value.w * dpr
  canvas.value.height = board.value.h * dpr
  ctx = canvas.value.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  redraw()
}

function paint(s) {
  const { w, h } = board.value
  const p = s.pts
  if (p.length < 2) return
  ctx.strokeStyle = s.color
  ctx.fillStyle = s.color
  ctx.lineWidth = Math.max(1, (s.size / 1000) * w)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const X = (i) => (p[i] / SCALE) * w
  const Y = (i) => (p[i + 1] / SCALE) * h
  if (p.length === 2) {
    ctx.beginPath()
    ctx.arc(X(0), Y(0), ctx.lineWidth / 2, 0, Math.PI * 2)
    ctx.fill()
    return
  }
  ctx.beginPath()
  ctx.moveTo(X(0), Y(0))
  // Kurva halus: titik tengah antar titik sebagai ujung quadratic
  for (let i = 2; i < p.length - 2; i += 2) {
    ctx.quadraticCurveTo(X(i), Y(i), (X(i) + X(i + 2)) / 2, (Y(i) + Y(i + 2)) / 2)
  }
  ctx.lineTo(X(p.length - 2), Y(p.length - 2))
  ctx.stroke()
}

function redraw() {
  if (!ctx) return
  const { w, h } = board.value
  ctx.clearRect(0, 0, w, h)
  for (const s of props.strokes()) paint(s)
  if (current) paint(current)
}
watch(() => props.version, redraw)

function point(e) {
  const r = canvas.value.getBoundingClientRect()
  const x = Math.round(((e.clientX - r.left) / r.width) * SCALE)
  const y = Math.round(((e.clientY - r.top) / r.height) * SCALE)
  return [Math.min(SCALE, Math.max(0, x)), Math.min(SCALE, Math.max(0, y))]
}

function newStroke(start) {
  return { id: crypto.randomUUID(), color: color.value, size: size.value, pts: [...start], at: Date.now() }
}

function onDown(e) {
  if (e.button !== undefined && e.button !== 0) return
  canvas.value.setPointerCapture(e.pointerId)
  current = newStroke(point(e))
  lastLive = 0
  redraw()
}

function onMove(e) {
  if (!current) return
  const events = e.getCoalescedEvents?.() || [e]
  for (const ev of events) {
    const [x, y] = point(ev)
    const n = current.pts.length
    // Lewati titik yang terlalu rapat
    if (Math.abs(x - current.pts[n - 2]) + Math.abs(y - current.pts[n - 1]) < 12) continue
    current.pts.push(x, y)
  }
  if (current.pts.length >= MAX_PTS) {
    // Goresan panjang dipecah agar payload broadcast tetap kecil
    const tail = current.pts.slice(-2)
    emit('draw', current, true)
    current = newStroke(tail)
  }
  redraw()
  const now = performance.now()
  if (now - lastLive > LIVE_MS) {
    lastLive = now
    emit('draw', current, false)
  }
}

function onUp() {
  if (!current) return
  emit('draw', current, true)
  current = null
}

function download() {
  const out = document.createElement('canvas')
  out.width = canvas.value.width
  out.height = canvas.value.height
  const c = out.getContext('2d')
  c.fillStyle = '#ffffff'
  c.fillRect(0, 0, out.width, out.height)
  c.drawImage(canvas.value, 0, 0)
  const a = document.createElement('a')
  a.href = out.toDataURL('image/png')
  a.download = `kongkow-whiteboard-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.png`
  a.click()
}

function onKey(e) {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
    e.preventDefault()
    emit('undo')
  }
}

onMounted(() => {
  ro = new ResizeObserver(fit)
  ro.observe(wrap.value)
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  ro?.disconnect()
  window.removeEventListener('keydown', onKey)
  onUp()
})
</script>

<template>
  <div class="flex h-full w-full flex-col gap-2">
    <!-- Toolbar -->
    <div class="flex flex-wrap items-center gap-2 rounded-xl bg-slate-800/80 px-2 py-1.5 text-sm text-slate-200">
      <span class="flex items-center gap-1.5 px-1 font-medium"><Icon name="pencil" :size="16" /> Whiteboard</span>
      <span class="h-5 w-px bg-white/15" />
      <button
        v-for="c in COLORS"
        :key="c"
        type="button"
        class="size-6 rounded-full ring-2 transition"
        :class="color === c ? 'scale-110 ring-white' : 'ring-transparent hover:ring-white/40'"
        :style="{ backgroundColor: c }"
        :title="`Color ${c}`"
        @click="color = c"
      />
      <span class="h-5 w-px bg-white/15" />
      <button
        v-for="s in SIZES"
        :key="s.id"
        type="button"
        class="flex size-8 items-center justify-center rounded-lg transition"
        :class="size === s.id ? 'bg-white/15' : 'hover:bg-white/10'"
        :title="s.label"
        @click="size = s.id"
      >
        <span class="rounded-full bg-current" :style="{ width: `${4 + s.id}px`, height: `${4 + s.id}px` }" />
      </button>
      <span class="h-5 w-px bg-white/15" />
      <button type="button" class="flex size-8 items-center justify-center rounded-lg hover:bg-white/10" title="Undo your last stroke (Ctrl/⌘+Z)" @click="emit('undo')">
        <Icon name="undo" :size="17" />
      </button>
      <button type="button" class="flex size-8 items-center justify-center rounded-lg hover:bg-white/10" title="Download as PNG" @click="download">
        <Icon name="download" :size="17" />
      </button>
      <template v-if="isHost">
        <button v-if="!confirmClear" type="button" class="flex size-8 items-center justify-center rounded-lg hover:bg-white/10" title="Clear the board for everyone" @click="confirmClear = true">
          <Icon name="trash" :size="17" />
        </button>
        <span v-else class="flex items-center gap-1">
          <button type="button" class="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-500" @click="emit('clear'); confirmClear = false">Clear for everyone</button>
          <button type="button" class="rounded-lg px-2 py-1 text-xs hover:bg-white/10" @click="confirmClear = false">Cancel</button>
        </span>
      </template>
      <button type="button" class="ml-auto flex items-center gap-1.5 rounded-lg px-2.5 py-1 hover:bg-white/10" title="Back to the call" @click="emit('close')">
        <Icon name="x" :size="16" /> Close
      </button>
    </div>

    <!-- Papan -->
    <div ref="wrap" class="relative flex min-h-0 flex-1 items-center justify-center">
      <canvas
        ref="canvas"
        class="touch-none rounded-xl bg-white shadow-lg"
        :style="{ width: `${board.w}px`, height: `${board.h}px`, cursor: 'crosshair' }"
        @pointerdown="onDown"
        @pointermove="onMove"
        @pointerup="onUp"
        @pointercancel="onUp"
      />
    </div>
  </div>
</template>
