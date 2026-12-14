/**
 * GET /api/usage
 * Response: { config_id, period_start, period_end, used_minutes, limit_minutes, remaining_minutes, source, open_estimated, updated_at }
 *
 * Perkiraan pemakaian LiveKit untuk config yang sedang aktif (dipilih di /admin). Lihat netlify/lib/usage.js.
 */
import { handler, json } from '../lib/common.js'
import { activeConfig } from '../lib/livekit.js'
import { usageFor } from '../lib/usage.js'

export default handler(async (req) => {
  if (req.method !== 'GET') return json(405, { error: 'Method not allowed' })
  const body = await usageFor(await activeConfig())
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=60' },
  })
})

export const config = { path: '/api/usage' }
