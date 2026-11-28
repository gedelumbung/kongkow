import { createClient } from '@supabase/supabase-js'
import { RoomServiceClient } from 'livekit-server-sdk'
import { createHash, timingSafeEqual } from 'node:crypto'

export const ROOM_CODE_RE = /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/
export const GUEST_ID_RE = /^[A-Za-z0-9-]{8,64}$/
export const HOST_SECRET_RE = /^[0-9a-f]{64}$/
export const NAME_MAX = 50
export const ROOM_TTL_MS = 24 * 60 * 60 * 1000

export class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

export function env(name) {
  const value = process.env[name]
  if (!value) throw new HttpError(500, `Server is not configured: env ${name} is empty`)
  return value
}

export const json = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  })

/** Bungkus handler: error -> JSON response yang rapi. */
export const handler = (fn) => async (req, context) => {
  try {
    return await fn(req, context)
  } catch (err) {
    if (err instanceof HttpError) return json(err.status, { error: err.message })
    console.error(err)
    return json(500, { error: 'Internal server error' })
  }
}

export async function readJson(req) {
  if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed')
  try {
    return await req.json()
  } catch {
    throw new HttpError(400, 'Body must be JSON')
  }
}

export function normalizeCode(code) {
  const c = String(code || '').trim().toLowerCase()
  if (!ROOM_CODE_RE.test(c)) throw new HttpError(400, 'Invalid room code')
  return c
}

/** Service-role client — wajib, karena host_secret_hash tidak bisa dibaca dengan anon key. */
let adminClient
export function supabaseAdmin() {
  adminClient ||= createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  return adminClient
}

const ROOM_COLUMNS = 'id, room_code, title, is_active, max_participants, scheduled_at, created_at, last_active_at, host_secret_hash'

export async function getRoomPrivate(code) {
  const { data, error } = await supabaseAdmin().from('rooms').select(ROOM_COLUMNS).eq('room_code', code).maybeSingle()
  if (error) {
    console.error('getRoomPrivate:', error.code, error.message, error.hint || '')
    throw new HttpError(500, 'Could not read room data')
  }
  return data
}

export const sha256Hex = (s) => createHash('sha256').update(s, 'utf8').digest('hex')

/** Bandingkan SHA-256(host_secret) dengan hash tersimpan (constant-time). */
export function isHostSecretValid(room, hostSecret) {
  if (!room?.host_secret_hash || typeof hostSecret !== 'string' || !HOST_SECRET_RE.test(hostSecret)) return false
  const a = Buffer.from(sha256Hex(hostSecret), 'hex')
  const b = Buffer.from(room.host_secret_hash, 'hex')
  return a.length === b.length && timingSafeEqual(a, b)
}

/** Ambil room + pastikan pemanggil adalah host. */
export async function requireHost(body) {
  const code = normalizeCode(body.room_code)
  const room = await getRoomPrivate(code)
  if (!room) throw new HttpError(404, 'Room not found')
  if (!isHostSecretValid(room, body.host_secret)) throw new HttpError(403, 'Only the host can do this')
  return { code, room }
}

/**
 * Auto-expire (Addendum §5): room kedaluwarsa jika aktivitas terakhirnya > 24 jam lalu.
 * Aktivitas = yang terbaru dari created_at, scheduled_at, last_active_at — sehingga room terjadwal
 * dan tautan yang rutin dipakai tidak ikut kedaluwarsa. Syarat "tanpa peserta aktif" dicek terpisah ke LiveKit.
 */
export function isPastTtl(room, now = Date.now()) {
  const last = Math.max(
    ...[room.created_at, room.scheduled_at, room.last_active_at].filter(Boolean).map((t) => new Date(t).getTime()),
  )
  return now - last > ROOM_TTL_MS
}

/** LIVEKIT_URL berupa wss://… ; RoomService API memakai https://… */
export function livekitHttpUrl() {
  return env('LIVEKIT_URL').replace(/^ws(s?):\/\//, 'http$1://')
}

export function roomService() {
  return new RoomServiceClient(livekitHttpUrl(), env('LIVEKIT_API_KEY'), env('LIVEKIT_API_SECRET'))
}

/** Jumlah peserta yang sedang ada di room LiveKit (0 jika room belum/tidak ada). */
export async function liveParticipantCount(code) {
  try {
    return (await roomService().listParticipants(code)).length
  } catch (e) {
    if (e?.status === 401 || e?.status === 403) {
      console.error('LiveKit auth gagal:', e.message)
      throw new HttpError(500, 'LiveKit is misconfigured: check LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET')
    }
    return 0 // room LiveKit belum dibuat (belum ada yang join)
  }
}

export async function deactivateRoom(roomId) {
  const { error } = await supabaseAdmin().from('rooms').update({ is_active: false }).eq('id', roomId)
  if (error) throw new HttpError(500, 'Could not close the room')
}
