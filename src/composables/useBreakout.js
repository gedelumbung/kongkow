import { ref, computed } from 'vue'
import { breakoutApi } from '../lib/rooms'

const POLL_MS = 30_000 // cadangan kalau pemberitahuan dari server terlewat
const PANEL_POLL_MS = 8_000 // panel host terbuka: ikuti siapa yang pindah
const RETRY_MS = 3_000

/**
 * Sesi breakout dari sudut pandang satu peserta. Server yang menentukan di room mana kita seharusnya berada;
 * paket "sync" hanya tanda untuk bertanya lagi. Kalau jawabannya beda dengan room saat ini → onMove().
 */
export function useBreakout({ code, name, currentRoom, onMove, onAnnounce }) {
  const state = ref(null) // jawaban /api/breakout
  const busy = ref(false)
  const now = ref(Date.now())
  let clockOffset = 0 // jam server - jam lokal
  let seq = 0
  let disposed = false
  let panelOpen = false
  let pollTimer = null
  let syncTimer = null
  let endTimer = null
  const ticker = setInterval(() => (now.value = Date.now()), 1000)

  const active = computed(() => !!state.value?.active)
  const secondsLeft = computed(() => {
    if (!active.value || !state.value.ends_at) return null
    return Math.max(0, Math.ceil((new Date(state.value.ends_at).getTime() - now.value - clockOffset) / 1000))
  })

  function apply(next) {
    state.value = next
    now.value = Date.now()
    clockOffset = new Date(next.now).getTime() - Date.now()
    clearTimeout(endTimer)
    if (next.active && next.ends_at) {
      const ms = new Date(next.ends_at).getTime() - new Date(next.now).getTime()
      endTimer = setTimeout(() => sync(), ms + 300)
    }
    schedule()
    if (next.current !== currentRoom) onMove()
  }

  async function request(action, data) {
    const id = ++seq
    const next = await breakoutApi(code, action, data)
    if (!disposed && id === seq && next.now) apply(next) // abaikan jawaban yang sudah kedaluwarsa
    return next
  }

  async function refresh(retries = 0) {
    try {
      await request('state')
    } catch (e) {
      if (disposed) return
      console.warn('breakout state:', e.message)
      if (retries > 0) syncTimer = setTimeout(() => refresh(retries - 1), RETRY_MS)
      else schedule()
    }
  }

  function schedule() {
    clearTimeout(pollTimer)
    if (disposed || !(active.value || currentRoom)) return
    pollTimer = setTimeout(() => refresh(), panelOpen ? PANEL_POLL_MS : POLL_MS)
  }

  /** Tanya server lagi, dengan jeda acak supaya seluruh peserta tidak meminta bersamaan. */
  function sync() {
    clearTimeout(syncTimer)
    syncTimer = setTimeout(() => refresh(3), Math.random() * 600)
  }

  function onServerMessage(msg) {
    if (msg?.type === 'sync') sync()
    else if (msg?.type === 'announce' && msg.text) onAnnounce({ from: msg.from, text: msg.text })
  }

  /** Jalankan aksi; melempar error supaya pemanggil bisa menampilkannya. */
  async function act(action, data) {
    if (busy.value) return
    busy.value = true
    try {
      return await request(action, data)
    } catch (e) {
      if (e.status === 409) refresh(3) // state kita usang: sesi sudah ditutup atau sudah dibuka di tab lain
      throw e
    } finally {
      busy.value = false
    }
  }

  function setPanelOpen(open) {
    panelOpen = open
    if (open) refresh()
  }

  function dispose() {
    disposed = true
    clearInterval(ticker)
    clearTimeout(pollTimer)
    clearTimeout(syncTimer)
    clearTimeout(endTimer)
  }

  return {
    state,
    active,
    busy,
    secondsLeft,
    sync,
    refresh,
    onServerMessage,
    setPanelOpen,
    dispose,
    start: (data) => act('start', data),
    end: () => act('end'),
    move: (n) => act('move', { n }),
    assign: (identity, n) => act('assign', { identity, n }),
    setTimer: (minutes) => act('timer', { minutes }),
    // Tidak mengubah state, jadi tidak lewat request()
    announce: (text) => breakoutApi(code, 'announce', { text, from: name }),
  }
}

export function formatCountdown(s) {
  const h = Math.floor(s / 3600)
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0')
  const ss = String(s % 60).padStart(2, '0')
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}
