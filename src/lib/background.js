import { ref, watch } from 'vue'

/**
 * Efek background kamera (blur atau gambar) memakai @livekit/track-processors (MediaPipe selfie
 * segmenter). Library + model dimuat lazy saat pertama dipakai agar bundle awal tetap kecil.
 *
 * Mode yang disimpan: 'off' | 'slight' | 'blur' | 'img:<preset>' | 'custom:<id>'.
 * Gambar upload disimpan di IndexedDB browser ini saja — tidak pernah dikirim ke server;
 * peserta lain hanya menerima video yang sudah diproses.
 */
export const BG_MODES = [
  { id: 'off', label: 'Off' },
  { id: 'slight', label: 'Slight blur', radius: 6 },
  { id: 'blur', label: 'Blur', radius: 16 },
]
export const BG_PRESETS = [
  { id: 'office', label: 'Office' },
  { id: 'living-room', label: 'Living room' },
  { id: 'library', label: 'Library' },
  { id: 'beach', label: 'Beach' },
  { id: 'aurora', label: 'Aurora' },
  { id: 'dusk', label: 'Dusk' },
]
export const presetUrl = (id) => `/backgrounds/${id}.svg`
export const MAX_CUSTOM = 6

const KEY = 'kongkow_background'
const PROCESSOR_NAME = 'kongkow-background'
const OUT_W = 1280
const OUT_H = 720

function validMode(m) {
  if (typeof m !== 'string') return false
  if (BG_MODES.some((x) => x.id === m)) return true
  if (m.startsWith('img:')) return BG_PRESETS.some((p) => p.id === m.slice(4))
  return /^custom:[\w-]{1,64}$/.test(m) // keberadaannya dicek saat diterapkan
}

let stored = null
try {
  stored = localStorage.getItem(KEY)
} catch {}
export const backgroundMode = ref(validMode(stored) ? stored : 'off')
watch(backgroundMode, (v) => {
  try {
    localStorage.setItem(KEY, v)
  } catch {}
})

/** Label singkat untuk mode aktif (tooltip / toast). */
export function backgroundLabel(mode) {
  const base = BG_MODES.find((m) => m.id === mode)
  if (base) return base.label
  if (mode.startsWith('img:')) return BG_PRESETS.find((p) => p.id === mode.slice(4))?.label || 'Image'
  return 'Your image'
}

// ---------- Gambar upload (IndexedDB) ----------
const DB_NAME = 'kongkow'
const STORE = 'backgrounds'
let dbPromise = null
function db() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' })
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return dbPromise
}
async function tx(mode, fn) {
  const d = await db()
  return new Promise((resolve, reject) => {
    const t = d.transaction(STORE, mode)
    const out = fn(t.objectStore(STORE))
    t.oncomplete = () => resolve(out?.result)
    t.onerror = () => reject(t.error)
    t.onabort = () => reject(t.error)
  })
}

/** Gambar upload: [{ id, url }] (url = object URL, berlaku selama tab terbuka). */
export const customBackgrounds = ref([])
const objectUrls = new Map() // id -> object URL
let customLoaded = null

export function loadCustomBackgrounds() {
  customLoaded ??= (async () => {
    try {
      const rows = (await tx('readonly', (s) => s.getAll())) || []
      rows.sort((a, b) => a.at - b.at)
      for (const r of rows) if (!objectUrls.has(r.id)) objectUrls.set(r.id, URL.createObjectURL(r.blob))
      customBackgrounds.value = rows.map((r) => ({ id: r.id, url: objectUrls.get(r.id) }))
    } catch (e) {
      console.warn('background images unavailable:', e?.message)
    }
  })()
  return customLoaded
}

/** Gambar dipotong "cover" ke 16:9 lalu dikompres, supaya ringan disimpan & dipakai. */
async function toCoverJpeg(source) {
  const bmp = source instanceof Blob ? await createImageBitmap(source) : source
  const canvas = document.createElement('canvas')
  canvas.width = OUT_W
  canvas.height = OUT_H
  const c = canvas.getContext('2d')
  const sw = bmp.width
  const sh = bmp.height
  const scale = Math.max(OUT_W / sw, OUT_H / sh)
  const w = sw * scale
  const h = sh * scale
  c.drawImage(bmp, (OUT_W - w) / 2, (OUT_H - h) / 2, w, h)
  bmp.close?.()
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not process the image'))), 'image/jpeg', 0.88),
  )
}

/** Simpan gambar dari file input. Mengembalikan mode baru ('custom:<id>'). */
export async function addCustomBackground(file) {
  if (!file?.type?.startsWith('image/')) throw new Error('Please choose an image file')
  if (file.size > 20 * 1024 * 1024) throw new Error('Image is too large (max 20 MB)')
  await loadCustomBackgrounds()
  let blob
  try {
    blob = await toCoverJpeg(file)
  } catch {
    throw new Error('Could not read this image')
  }
  const id = crypto.randomUUID()
  await tx('readwrite', (s) => s.put({ id, blob, at: Date.now() }))
  objectUrls.set(id, URL.createObjectURL(blob))
  const list = [...customBackgrounds.value, { id, url: objectUrls.get(id) }]
  // Simpan paling banyak MAX_CUSTOM; yang tertua dihapus
  while (list.length > MAX_CUSTOM) await removeCustomBackground(list.shift().id, false)
  customBackgrounds.value = list
  return `custom:${id}`
}

export async function removeCustomBackground(id, update = true) {
  await tx('readwrite', (s) => s.delete(id))
  const url = objectUrls.get(id)
  objectUrls.delete(id)
  if (update) customBackgrounds.value = customBackgrounds.value.filter((b) => b.id !== id)
  if (url) setTimeout(() => URL.revokeObjectURL(url), 5000) // processor mungkin masih memuatnya
}

// ---------- Resolusi gambar untuk processor ----------
const presetCache = new Map() // id -> Promise<object URL>

/** SVG preset dirasterisasi dulu ke JPEG — processor butuh gambar bitmap ber-ukuran pasti. */
function presetImage(id) {
  if (!presetCache.has(id)) {
    const p = new Promise((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => reject(new Error('Could not load the background image'))
      img.src = presetUrl(id)
    })
      .then((img) => toCoverJpeg(img))
      .then((blob) => URL.createObjectURL(blob))
    p.catch(() => presetCache.delete(id))
    presetCache.set(id, p)
  }
  return presetCache.get(id)
}

async function imagePathFor(mode) {
  if (mode.startsWith('img:')) return presetImage(mode.slice(4))
  if (mode.startsWith('custom:')) {
    await loadCustomBackgrounds()
    const url = objectUrls.get(mode.slice(7))
    if (!url) throw new Error('That background image is no longer saved in this browser')
    return url
  }
  return null
}

// ---------- Processor ----------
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
  const current = track.getProcessor?.()
  if (mode === 'off' || !validMode(mode)) {
    if (current) await track.stopProcessor()
    return
  }
  const blur = BG_MODES.find((m) => m.id === mode)?.radius
  const opts = blur ? { mode: 'background-blur', blurRadius: blur } : { mode: 'virtual-background', imagePath: await imagePathFor(mode) }

  const { BackgroundProcessor, supportsBackgroundProcessors } = await load()
  if (!supportsBackgroundProcessors()) throw new Error('Background effects are not supported in this browser')
  if (current?.name === PROCESSOR_NAME && current.switchTo) {
    await current.switchTo(opts)
    return
  }
  await track.setProcessor(BackgroundProcessor(opts, PROCESSOR_NAME))
}
