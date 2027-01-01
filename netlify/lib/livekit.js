/**
 * Beberapa project LiveKit (mis. beberapa akun free tier) yang bisa dipilih dari /admin.
 *
 * Slot 0  = LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET (tanpa akhiran, seperti sebelumnya)
 * Slot N  = LIVEKIT_URL_N, LIVEKIT_API_KEY_N, LIVEKIT_API_SECRET_N   (N = 1..9)
 * Opsional per slot: LIVEKIT_PROJECT_ID_N, LIVEKIT_MONTHLY_MINUTES_N, LIVEKIT_BILLING_DAY_N
 * (dua yang terakhir jatuh ke versi tanpa akhiran bila kosong).
 *
 * Slot yang aktif disimpan di tabel app_settings, jadi bisa diganti tanpa redeploy.
 * Room yang sedang berjalan tetap di project tempat pesertanya berada, supaya peserta tidak terpisah.
 */
import { RoomServiceClient, WebhookReceiver } from 'livekit-server-sdk'
import { HttpError, supabaseAdmin } from './common.js'
import { allLiveRoomNames, baseCode } from '../../src/lib/breakout.js'

const MAX_SLOT = 9
const ACTIVE_KEY = 'livekit_active_config'
const ACTIVE_CACHE_MS = 10_000

const read = (name, id) => (process.env[id === 0 ? name : `${name}_${id}`] || '').trim()
const posInt = (s) => {
  const n = Number.parseInt(s || '', 10)
  return Number.isFinite(n) && n > 0 ? n : null
}

let configs
/** Semua slot yang punya setidaknya satu variabel terisi. */
export function livekitConfigs() {
  if (configs) return configs
  configs = []
  for (let id = 0; id <= MAX_SLOT; id++) {
    const url = read('LIVEKIT_URL', id)
    const apiKey = read('LIVEKIT_API_KEY', id)
    const apiSecret = read('LIVEKIT_API_SECRET', id)
    if (!url && !apiKey && !apiSecret) continue
    configs.push({
      id,
      envSuffix: id === 0 ? '' : `_${id}`,
      url,
      apiKey,
      apiSecret,
      complete: Boolean(url && apiKey && apiSecret),
      projectId: read('LIVEKIT_PROJECT_ID', id) || null,
      monthlyMinutes: posInt(read('LIVEKIT_MONTHLY_MINUTES', id) || read('LIVEKIT_MONTHLY_MINUTES', 0)),
      billingDay: Math.min(28, posInt(read('LIVEKIT_BILLING_DAY', id) || read('LIVEKIT_BILLING_DAY', 0)) || 1),
    })
  }
  return configs
}

export const usableConfigs = () => livekitConfigs().filter((c) => c.complete)

// ---------- Slot aktif ----------
let activeCache = null

async function storedActiveId() {
  if (activeCache && Date.now() - activeCache.at < ACTIVE_CACHE_MS) return activeCache.id
  const { data, error } = await supabaseAdmin().from('app_settings').select('value').eq('key', ACTIVE_KEY).maybeSingle()
  if (error) {
    // Migrasi 004 belum dijalankan → pakai slot pertama
    console.warn('app_settings:', error.code, error.message)
    return null
  }
  const id = data ? Number(data.value) : null
  activeCache = { at: Date.now(), id }
  return id
}

/** Config yang dipakai untuk sesi baru. */
export async function activeConfig() {
  const usable = usableConfigs()
  if (!usable.length) {
    throw new HttpError(500, 'LiveKit is not configured: set LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET')
  }
  const id = await storedActiveId()
  return usable.find((c) => c.id === id) || usable[0]
}

export async function setActiveConfig(id) {
  const cfg = usableConfigs().find((c) => c.id === id)
  if (!cfg) throw new HttpError(400, 'Unknown or incomplete LiveKit config')
  const { error } = await supabaseAdmin()
    .from('app_settings')
    .upsert({ key: ACTIVE_KEY, value: id, updated_at: new Date().toISOString() })
  if (error) {
    console.error('setActiveConfig:', error.code, error.message)
    throw new HttpError(500, 'Could not save the active config. Did you run 004_livekit_configs.sql?')
  }
  activeCache = { at: Date.now(), id }
  return cfg
}

// ---------- Klien RoomService ----------
/** LIVEKIT_URL berupa wss://… ; RoomService API memakai https://… */
export const livekitHttpUrl = (cfg) => cfg.url.replace(/^ws(s?):\/\//, 'http$1://')

const services = new Map()
export function roomService(cfg) {
  if (!services.has(cfg.id)) services.set(cfg.id, new RoomServiceClient(livekitHttpUrl(cfg), cfg.apiKey, cfg.apiSecret))
  return services.get(cfg.id)
}

const isAuthError = (e) => e?.status === 401 || e?.status === 403

/**
 * Di project mana meeting ini sedang berlangsung, termasuk breakout room-nya? Dicek di config aktif dulu,
 * lalu yang lain. Kalau tidak ada peserta di mana pun → config aktif.
 *
 * rooms        : Map nama room LiveKit → peserta, untuk room yang sedang terbuka
 * participants : gabungan semua room, satu baris per identity (saat pindah room, peserta bisa sesaat ada di dua room)
 */
export async function locateRoom(code) {
  const active = await activeConfig()
  const find = async (cfg) => {
    const rooms = new Map()
    try {
      const open = await roomService(cfg).listRooms(allLiveRoomNames(code))
      const lists = await Promise.all(open.map((r) => roomService(cfg).listParticipants(r.name).catch(() => [])))
      open.forEach((r, i) => rooms.set(r.name, lists[i]))
    } catch (e) {
      console.error(`listRooms (slot ${cfg.id}):`, e?.message)
      if (isAuthError(e) && cfg.id === active.id) {
        throw new HttpError(500, `LiveKit is misconfigured: check LIVEKIT_URL${cfg.envSuffix}, LIVEKIT_API_KEY${cfg.envSuffix} and LIVEKIT_API_SECRET${cfg.envSuffix}`)
      }
    }
    const participants = [...new Map([...rooms.values()].flat().map((p) => [p.identity, p])).values()]
    return { config: cfg, rooms, participants }
  }
  const main = await find(active)
  if (main.participants.length) return main
  const others = await Promise.all(usableConfigs().filter((c) => c.id !== active.id).map(find))
  return others.find((r) => r.participants.length) || main
}

/**
 * Apakah sesi LiveKit untuk room ini (atau breakout-nya) masih berjalan di salah satu project? LiveKit menahan
 * room ~20 detik (departure timeout) setelah peserta terakhir keluar, jadi F5 tidak dianggap "semua keluar".
 */
export async function liveRoomExists(code) {
  const found = await Promise.all(
    usableConfigs().map(async (cfg) => {
      try {
        return (await roomService(cfg).listRooms(allLiveRoomNames(code))).length > 0
      } catch (e) {
        console.warn(`listRooms (slot ${cfg.id}):`, e?.message)
        return true // ragu → jangan hapus chat
      }
    }),
  )
  return found.some(Boolean)
}

/**
 * Kode room yang sedang live di project mana pun; breakout dihitung sebagai room utamanya.
 * Melempar error kalau salah satu project gagal dicek.
 */
export async function liveRoomCodes(codes) {
  if (!codes.length) return new Set()
  const lists = await Promise.all(usableConfigs().map((cfg) => roomService(cfg).listRooms()))
  return new Set(lists.flat().map((r) => baseCode(r.name)))
}

/** Verifikasi webhook dengan kunci project mana pun yang cocok. */
export async function receiveWebhook(body, authorization) {
  for (const cfg of usableConfigs()) {
    try {
      return await new WebhookReceiver(cfg.apiKey, cfg.apiSecret).receive(body, authorization)
    } catch {
      // coba kunci berikutnya
    }
  }
  throw new HttpError(401, 'Invalid webhook signature')
}
