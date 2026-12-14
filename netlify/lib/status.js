/** Pemeriksaan status sebuah config LiveKit: koneksi API, cek join, dan kesimpulan kuota. */
import { AccessToken } from 'livekit-server-sdk'
import { roomService, livekitHttpUrl } from './livekit.js'

export const maskKey = (k) => (k.length > 8 ? `${k.slice(0, 5)}…${k.slice(-4)}` : k ? '••••' : '')
export const hostOf = (url) => {
  try {
    return new URL(url.replace(/^ws/, 'http')).host
  } catch {
    return url
  }
}

export async function check(cfg) {
  if (!cfg.complete) return { ok: false, error: 'Incomplete: URL, API key and secret are all required', live_rooms: 0 }
  try {
    const rooms = await roomService(cfg).listRooms()
    return { ok: true, live_rooms: rooms.length, live_participants: rooms.reduce((n, r) => n + (r.numParticipants || 0), 0) }
  } catch (e) {
    return { ok: false, error: e?.status === 401 || e?.status === 403 ? 'Invalid API key or secret' : e?.message || 'Unreachable', live_rooms: 0 }
  }
}

/**
 * Apakah project ini masih menerima peserta baru? Memanggil /rtc/validate dengan token join percobaan,
 * endpoint yang sama yang dipakai livekit-client untuk mencari tahu kenapa koneksi ditolak.
 * Tidak membuka sesi, jadi tidak memakan menit.
 */
export async function probeJoin(cfg) {
  const at = new AccessToken(cfg.apiKey, cfg.apiSecret, { identity: 'kongkow-admin-probe', ttl: '1m' })
  at.addGrant({ roomJoin: true, room: 'kongkow-admin-probe', canPublish: false, canSubscribe: false })
  const url = new URL(livekitHttpUrl(cfg))
  url.pathname = `${url.pathname.replace(/\/$/, '')}/rtc/validate`
  url.searchParams.set('access_token', await at.toJwt())
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) })
    const text = (await res.text()).trim().slice(0, 300)
    if (res.ok) return { ok: true }
    // Room belum ada (auto-create dimatikan) bukan berarti kuota habis
    if (res.status === 404 && text.includes('room does not exist')) return { ok: true }
    return { ok: false, status: res.status, message: text || res.statusText }
  } catch (e) {
    return { ok: false, status: 0, message: e?.message || 'Unreachable' }
  }
}

/** Kesimpulan kuota dari cek join + perkiraan pemakaian. */
export function quotaState(health, join, usage) {
  if (!health.ok) return 'unknown' // key salah / tidak terjangkau: tidak bisa disimpulkan
  if (join && !join.ok && join.status >= 400 && join.status < 500) return 'exhausted'
  if (usage?.limit_minutes) {
    if (usage.remaining_minutes <= 0) return 'exhausted'
    if (usage.used_minutes / usage.limit_minutes >= 0.9) return 'low'
  }
  return join?.ok ? 'ok' : 'unknown'
}
