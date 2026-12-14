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
import { handler, readJson, json, HttpError } from '../lib/common.js'
import { livekitConfigs, activeConfig, setActiveConfig } from '../lib/livekit.js'
import { maskKey, hostOf, check, probeJoin, quotaState } from '../lib/status.js'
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
