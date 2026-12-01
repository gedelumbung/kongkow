import { ref, watch } from 'vue'

/**
 * Efek background kamera (blur) memakai @livekit/track-processors (MediaPipe selfie segmenter).
 * Library + model dimuat lazy saat pertama dipakai agar bundle awal tetap kecil.
 */
export const BG_MODES = [
  { id: 'off', label: 'Off' },
  { id: 'slight', label: 'Slight blur', radius: 6 },
  { id: 'blur', label: 'Blur', radius: 16 },
]
const KEY = 'kongkow_background'
const PROCESSOR_NAME = 'kongkow-background'

let stored = null
try {
  stored = localStorage.getItem(KEY)
} catch {}
export const backgroundMode = ref(BG_MODES.some((m) => m.id === stored) ? stored : 'off')
watch(backgroundMode, (v) => {
  try {
    localStorage.setItem(KEY, v)
  } catch {}
})

let lib = null
const load = () => (lib ??= import('@livekit/track-processors'))

/** Cek dukungan tanpa memuat library (WebGL2 + OffscreenCanvas/insertable streams). */
export function backgroundSupported() {
  if (typeof window === 'undefined') return false
  const hasStreams = 'MediaStreamTrackProcessor' in window || 'OffscreenCanvas' in window
  try {
    return hasStreams && !!document.createElement('canvas').getContext('webgl2')
  } catch {
    return false
  }
}

/** Terapkan mode background ke LocalVideoTrack (kamera). */
export async function applyBackground(track, mode = backgroundMode.value) {
  if (!track) return
  const opt = BG_MODES.find((m) => m.id === mode)
  const current = track.getProcessor?.()
  if (!opt?.radius) {
    if (current) await track.stopProcessor()
    return
  }
  const { BackgroundProcessor, supportsBackgroundProcessors } = await load()
  if (!supportsBackgroundProcessors()) throw new Error('Background blur is not supported in this browser')
  if (current?.name === PROCESSOR_NAME && current.switchTo) {
    await current.switchTo({ mode: 'background-blur', blurRadius: opt.radius })
    return
  }
  await track.setProcessor(BackgroundProcessor({ mode: 'background-blur', blurRadius: opt.radius }, PROCESSOR_NAME))
}
