import { ref, watch } from 'vue'

/**
 * Browser Guest Identity (Addendum §4) — pengganti Supabase Auth.
 *  kongkow_guest_id           : UUID v4, identitas peserta (= identity LiveKit)
 *  kongkow_display_name       : nama tampilan terakhir
 *  kongkow_host_{room_code}   : host_secret (32-byte hex) untuk room yang dibuat di browser ini
 *  kongkow_my_rooms           : daftar ringkas room yang dibuat di browser ini (untuk beranda)
 */
const KEY_GUEST = 'kongkow_guest_id'
const KEY_NAME = 'kongkow_display_name'
const KEY_ROOMS = 'kongkow_my_rooms'
const hostKey = (code) => `kongkow_host_${code}`
export const NAME_MAX = 50

const store = {
  get(k) {
    try {
      return localStorage.getItem(k)
    } catch {
      return null
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, v)
    } catch {}
  },
  remove(k) {
    try {
      localStorage.removeItem(k)
    } catch {}
  },
}

function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID()
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

// Cadangan in-memory bila localStorage diblokir (mode privat ketat)
let memGuestId = null
export function getGuestId() {
  let id = store.get(KEY_GUEST) || memGuestId
  if (!id) {
    id = uuid()
    store.set(KEY_GUEST, id)
  }
  memGuestId = id
  return id
}

export const displayName = ref(store.get(KEY_NAME) || '')
watch(displayName, (v) => {
  const clean = v.trim().slice(0, NAME_MAX)
  if (clean) store.set(KEY_NAME, clean)
})

export function generateHostSecret() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (x) => x.toString(16).padStart(2, '0')).join('')
}

export async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(buf), (x) => x.toString(16).padStart(2, '0')).join('')
}

export const getHostSecret = (code) => store.get(hostKey(code))
export const isHostOf = (code) => !!getHostSecret(code)

export const myRooms = ref(readRooms())
function readRooms() {
  try {
    const list = JSON.parse(store.get(KEY_ROOMS) || '[]')
    return Array.isArray(list) ? list.filter((r) => store.get(hostKey(r.room_code))) : []
  } catch {
    return []
  }
}

export function rememberHostedRoom(room, secret) {
  store.set(hostKey(room.room_code), secret)
  const entry = {
    room_code: room.room_code,
    title: room.title,
    scheduled_at: room.scheduled_at || null,
    created_at: new Date().toISOString(),
  }
  myRooms.value = [entry, ...myRooms.value.filter((r) => r.room_code !== room.room_code)].slice(0, 50)
  store.set(KEY_ROOMS, JSON.stringify(myRooms.value))
}

/** Hapus room dari daftar di browser ini (beserta host_secret-nya). */
export function forgetHostedRoom(code) {
  store.remove(hostKey(code))
  myRooms.value = myRooms.value.filter((r) => r.room_code !== code)
  store.set(KEY_ROOMS, JSON.stringify(myRooms.value))
}

/** Penanda "sedang di dalam room" per tab — agar F5 langsung masuk lagi tanpa Pre-Join. */
const activeKey = (code) => `kongkow_active_${code}`

// LiveKit memutus koneksi sendiri saat pagehide/beforeunload (refresh/tutup tab).
// Listener ini terdaftar saat app dimuat (sebelum LiveKit), sehingga disconnect akibat
// reload tidak menghapus penanda sesi.
let unloading = false
if (typeof window !== 'undefined') {
  const mark = () => (unloading = true)
  window.addEventListener('beforeunload', mark)
  window.addEventListener('pagehide', mark)
  window.addEventListener('pageshow', () => (unloading = false))
}
export const isUnloading = () => unloading
export function markActive(code, prefs) {
  try {
    sessionStorage.setItem(activeKey(code), JSON.stringify(prefs))
  } catch {}
}
export function clearActive(code) {
  if (unloading) return
  try {
    sessionStorage.removeItem(activeKey(code))
  } catch {}
}
export function getActive(code) {
  try {
    return JSON.parse(sessionStorage.getItem(activeKey(code)) || 'null')
  } catch {
    return null
  }
}
