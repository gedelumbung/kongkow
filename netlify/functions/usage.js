/**
 * GET /api/usage
 * Response: { period_start, period_end, used_minutes, limit_minutes, remaining_minutes, source, open_estimated, updated_at }
 *
 * Perkiraan pemakaian LiveKit (participant-minutes) pada periode billing berjalan.
 * LiveKit tidak punya API "sisa kuota", jadi dihitung sendiri:
 *  1. LiveKit Cloud Analytics API (butuh LIVEKIT_PROJECT_ID dan paket Scale ke atas). API ini hanya
 *     melayani 7 hari terakhir, jadi hanya bagian periode itu yang diambil dari sini.
 *  2. Log peserta KongKow (room_participants: joined_at → left_at) untuk sisanya, atau untuk
 *     seluruh periode bila Analytics API tidak tersedia.
 * Batas paket diisi sendiri lewat LIVEKIT_MONTHLY_MINUTES; tanggal reset lewat LIVEKIT_BILLING_DAY.
 */
import { AccessToken } from 'livekit-server-sdk'
import { handler, json, env, supabaseAdmin, roomService } from '../lib/common.js'

const CACHE_MS = 5 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000
const API_WINDOW_DAYS = 7
const MAX_SESSIONS = 300 // batas jumlah detail sesi yang diambil per perhitungan
const OPEN_CAP_MS = 30 * 60 * 1000 // baris tanpa left_at & sudah tidak live: anggap 30 menit
const TOKEN_TTL_MS = 6 * 60 * 60 * 1000 // sama dengan TTL token join

let cache = null

const intEnv = (name) => {
  const n = Number.parseInt(process.env[name] || '', 10)
  return Number.isFinite(n) && n > 0 ? n : null
}
const ymd = (d) => d.toISOString().slice(0, 10)
const tsMs = (t) => {
  if (!t) return null
  if (typeof t === 'string' || typeof t === 'number') return new Date(t).getTime()
  if (t.seconds !== undefined) return Number(t.seconds) * 1000 // Protobuf Timestamp sebagai objek
  return null
}

/** Awal & akhir periode billing (UTC) berdasarkan tanggal reset 1..28. */
function billingPeriod(now = new Date()) {
  const day = Math.min(28, intEnv('LIVEKIT_BILLING_DAY') || 1)
  let start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), day)
  if (start > now.getTime()) start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, day)
  const s = new Date(start)
  const end = Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + 1, day)
  return { start, end }
}

// ---------- Sumber 1: LiveKit Cloud Analytics API ----------
async function analyticsMinutes(fromMs) {
  const project = process.env.LIVEKIT_PROJECT_ID
  if (!project) return null
  const at = new AccessToken(env('LIVEKIT_API_KEY'), env('LIVEKIT_API_SECRET'), { ttl: '10m' })
  at.addGrant({ roomList: true })
  const headers = { Authorization: `Bearer ${await at.toJwt()}`, 'Content-Type': 'application/json' }
  const base = `https://cloud-api.livekit.io/api/project/${encodeURIComponent(project)}/sessions`

  const ids = []
  for (let page = 0; ids.length < MAX_SESSIONS; page++) {
    const qs = new URLSearchParams({ limit: '100', page: String(page), start: ymd(new Date(fromMs)), end: ymd(new Date()) })
    const res = await fetch(`${base}?${qs}`, { headers })
    if (!res.ok) throw new Error(`list sessions ${res.status}`)
    const { sessions = [] } = await res.json()
    for (const s of sessions) {
      // Tanggal "start" berbasis hari; buang sesi yang selesai sebelum awal jendela
      const ended = tsMs(s.endedAt)
      if (s.sessionId && !(ended && ended < fromMs)) ids.push(s.sessionId)
    }
    if (sessions.length < 100) break
  }

  let minutes = 0
  for (let i = 0; i < ids.length; i += 10) {
    const batch = await Promise.all(
      ids.slice(i, i + 10).map(async (id) => {
        const res = await fetch(`${base}/${encodeURIComponent(id)}`, { headers })
        if (!res.ok) throw new Error(`session detail ${res.status}`)
        return Number((await res.json()).connectionMinutes) || 0
      }),
    )
    minutes += batch.reduce((a, b) => a + b, 0)
  }
  return minutes
}

// ---------- Sumber 2: log peserta KongKow ----------
async function liveIdentities(roomCodes) {
  const live = new Set()
  if (!roomCodes.length) return live
  try {
    const rooms = await roomService().listRooms(roomCodes)
    await Promise.all(
      rooms.map(async (r) => {
        const ps = await roomService().listParticipants(r.name)
        for (const p of ps) live.add(`${r.name}|${p.identity}`)
      }),
    )
  } catch (e) {
    console.warn('usage: live check failed:', e?.message)
  }
  return live
}

async function logMinutes(fromMs, toMs) {
  if (toMs <= fromMs) return { minutes: 0, open: 0 }
  const { data, error } = await supabaseAdmin()
    .from('room_participants')
    .select('guest_id, joined_at, left_at, rooms!inner(room_code)')
    .gte('joined_at', new Date(fromMs).toISOString())
    .lt('joined_at', new Date(toMs).toISOString())
    .order('joined_at', { ascending: true })
    .limit(20000)
  if (error) throw new Error(`usage query failed: ${error.message}`)

  const now = Date.now()
  const openCodes = [...new Set(data.filter((r) => !r.left_at).map((r) => r.rooms.room_code))]
  const live = await liveIdentities(openCodes)

  // Join berikutnya dari tamu yang sama di room yang sama = batas akhir baris sebelumnya (mis. refresh)
  const nextJoin = new Map()
  const nextOf = new Array(data.length)
  for (let i = data.length - 1; i >= 0; i--) {
    const key = `${data[i].rooms.room_code}|${data[i].guest_id}`
    nextOf[i] = nextJoin.get(key) ?? Infinity
    nextJoin.set(key, new Date(data[i].joined_at).getTime())
  }

  let ms = 0
  let open = 0
  data.forEach((r, i) => {
    const start = new Date(r.joined_at).getTime()
    let end
    if (r.left_at) end = new Date(r.left_at).getTime()
    else {
      open++
      const key = `${r.rooms.room_code}|${r.guest_id}`
      const stillLive = live.has(key) && nextOf[i] === Infinity
      end = stillLive ? Math.min(now, start + TOKEN_TTL_MS) : start + OPEN_CAP_MS
    }
    end = Math.min(end, nextOf[i], now)
    if (end > start) ms += end - start
  })
  return { minutes: Math.ceil(ms / 60000), open }
}

async function compute() {
  const { start, end } = billingPeriod()
  const now = Date.now()
  const windowStart = Math.max(start, now - (API_WINDOW_DAYS - 1) * DAY_MS)

  let source = 'kongkow-log'
  let used = 0
  let open = 0
  let apiMinutes = null
  try {
    apiMinutes = await analyticsMinutes(windowStart)
  } catch (e) {
    console.warn('usage: analytics API unavailable:', e?.message)
  }
  if (apiMinutes !== null) {
    const older = await logMinutes(start, windowStart)
    used = apiMinutes + older.minutes
    open = older.open
    source = older.minutes ? 'mixed' : 'livekit-analytics'
  } else {
    const all = await logMinutes(start, now + 1)
    used = all.minutes
    open = all.open
  }

  const limit = intEnv('LIVEKIT_MONTHLY_MINUTES')
  return {
    period_start: new Date(start).toISOString(),
    period_end: new Date(end).toISOString(),
    used_minutes: used,
    limit_minutes: limit,
    remaining_minutes: limit === null ? null : Math.max(0, limit - used),
    source,
    open_estimated: open,
    updated_at: new Date(now).toISOString(),
  }
}

export default handler(async (req) => {
  if (req.method !== 'GET') return json(405, { error: 'Method not allowed' })
  if (!cache || Date.now() - cache.at > CACHE_MS) cache = { at: Date.now(), body: await compute() }
  return new Response(JSON.stringify(cache.body), {
    status: 200,
    headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=300' },
  })
})

export const config = { path: '/api/usage' }
