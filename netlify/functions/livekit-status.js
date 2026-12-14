/**
 * GET /api/livekit-status
 * Response: { label, host, api_key, quota: 'available' | 'exhausted' | 'unknown' }
 *
 * Config LiveKit yang sedang aktif, untuk kartu di halaman Home. API key disamarkan; secret tidak pernah dikirim.
 */
import { handler, json } from '../lib/common.js'
import { activeConfig } from '../lib/livekit.js'
import { maskKey, hostOf, check, probeJoin, quotaState } from '../lib/status.js'

const QUOTA_CACHE_MS = 60 * 1000
const quotaCache = new Map() // slot → { at, quota }

/** Hasil cek kuota di-cache per config; config aktif selalu dibaca ulang supaya switch di /admin langsung terlihat. */
async function quotaOf(cfg) {
  const hit = quotaCache.get(cfg.id)
  if (hit && Date.now() - hit.at < QUOTA_CACHE_MS) return hit.quota
  const [health, join] = await Promise.all([check(cfg), probeJoin(cfg)])
  const state = quotaState(health, join, null)
  const quota = state === 'exhausted' ? 'exhausted' : state === 'unknown' ? 'unknown' : 'available'
  quotaCache.set(cfg.id, { at: Date.now(), quota })
  return quota
}

async function compute() {
  const cfg = await activeConfig()
  return {
    label: cfg.id === 0 ? 'Default' : `Config #${cfg.id}`,
    host: hostOf(cfg.url),
    api_key: maskKey(cfg.apiKey),
    quota: await quotaOf(cfg),
  }
}

export default handler(async (req) => {
  if (req.method !== 'GET') return json(405, { error: 'Method not allowed' })
  return json(200, await compute()) // json() memakai cache-control: no-store
})

export const config = { path: '/api/livekit-status' }
