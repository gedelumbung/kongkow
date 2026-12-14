/**
 * POST /api/admin   (halaman /admin)
 * Body: { password, action: 'status' | 'activate', id? }
 *
 * status   → semua config LiveKit dari env, mana yang aktif, cek koneksi, cek join, perkiraan pemakaian,
 *            dan kesimpulan kuota (quota: 'ok' | 'low' | 'exhausted' | 'unknown').
 * activate → jadikan config `id` satu-satunya yang dipakai untuk sesi baru.
 *
 * Dilindungi ADMIN_PASSWORD (env Netlify). Tanpa env itu, endpoint ini mati.
 * API secret tidak pernah dikirim ke browser.
 */
import { createHash, timingSafeEqual } from 'node:crypto'
import { AccessToken } from 'livekit-server-sdk'
import { handler, readJson, json, HttpError } from '../lib/common.js'
import { livekitConfigs, activeConfig, setActiveConfig, roomService, livekitHttpUrl } from '../lib/livekit.js'
import { usageFor } from '../lib/usage.js'

const digest = (s) => createHash('sha256').update(String(s), 'utf8').digest()
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function requireAdmin(password) {
  const expected = process.env.ADMIN_PASSWORD
  if (!expected) throw new HttpError(503, 'Admin page is disabled: set ADMIN_PASSWORD in Netlify')
  if (typeof password !== 'string' || !timingSafeEqual(digest(password), digest(expected))) {
    await sleep(800) // perlambat tebakan password
    throw new HttpError(401, 'Wrong password')
  }
}

const maskKey = (k) => (k.length > 8 ? `${k.slice(0, 5)}…${k.slice(-4)}` : k ? '••••' : '')
const hostOf = (url) => {
  try {
    return new URL(url.replace(/^ws/, 'http')).host
  } catch {
    return url
  }
}

async function check(cfg) {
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
async function probeJoin(cfg) {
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
function quotaState(health, join, usage) {
  if (!health.ok) return 'unknown' // key salah / tidak terjangkau: tidak bisa disimpulkan
  if (join && !join.ok && join.status >= 400 && join.status < 500) return 'exhausted'
  if (usage?.limit_minutes) {
    if (usage.remaining_minutes <= 0) return 'exhausted'
    if (usage.used_minutes / usage.limit_minutes >= 0.9) return 'low'
  }
  return join?.ok ? 'ok' : 'unknown'
}

async function status() {
  const all = livekitConfigs()
  const active = all.some((c) => c.complete) ? await activeConfig() : null
  const configs = await Promise.all(
    all.map(async (cfg) => {
      const [health, join, usage] = await Promise.all([
        check(cfg),
        cfg.complete ? probeJoin(cfg) : null,
        cfg.complete ? usageFor(cfg).catch((e) => ({ error: e?.message })) : null,
      ])
      return {
        id: cfg.id,
        env_suffix: cfg.envSuffix,
        host: hostOf(cfg.url),
        api_key: maskKey(cfg.apiKey),
        has_secret: Boolean(cfg.apiSecret),
        complete: cfg.complete,
        project_id: cfg.projectId,
        active: cfg.id === active?.id,
        health,
        join,
        usage,
        quota: quotaState(health, join, usage?.error ? null : usage),
      }
    }),
  )
  return { active_id: active?.id ?? null, configs }
}

export default handler(async (req) => {
  const body = await readJson(req)
  await requireAdmin(body.password)
  switch (body.action) {
    case 'status':
      return json(200, await status())
    case 'activate': {
      const id = Number(body.id)
      if (!Number.isInteger(id)) throw new HttpError(400, 'id is required')
      await setActiveConfig(id)
      return json(200, await status())
    }
    default:
      throw new HttpError(400, 'Unknown action')
  }
})

export const config = { path: '/api/admin' }
