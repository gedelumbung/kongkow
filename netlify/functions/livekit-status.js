/**
 * GET /api/livekit-status
 * Response: { label, host, api_key, quota: 'available' | 'exhausted' | 'unknown' }
 *
 * Config LiveKit yang sedang aktif, untuk kartu di halaman Home. API key disamarkan; secret tidak pernah dikirim.
 */
import { handler, json } from '../lib/common.js'
import { activeConfig } from '../lib/livekit.js'
import { maskKey, hostOf, check, probeJoin, quotaState } from '../lib/status.js'

const CACHE_MS = 60 * 1000
let cache = null

async function compute() {
  const cfg = await activeConfig()
  const [health, join] = await Promise.all([check(cfg), probeJoin(cfg)])
  const state = quotaState(health, join, null)
  return {
    label: cfg.id === 0 ? 'Default' : `Config #${cfg.id}`,
    host: hostOf(cfg.url),
    api_key: maskKey(cfg.apiKey),
    quota: state === 'exhausted' ? 'exhausted' : state === 'unknown' ? 'unknown' : 'available',
  }
}

export default handler(async (req) => {
  if (req.method !== 'GET') return json(405, { error: 'Method not allowed' })
  if (!cache || Date.now() - cache.at > CACHE_MS) cache = { at: Date.now(), body: await compute() }
  return new Response(JSON.stringify(cache.body), {
    status: 200,
    headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=30' },
  })
})

export const config = { path: '/api/livekit-status' }
