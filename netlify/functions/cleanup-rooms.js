/**
 * Scheduled Function (tiap jam) — Auto-Expire (Addendum §5).
 * Menutup room aktif yang sudah lewat TTL 24 jam dan tidak memiliki peserta di LiveKit.
 */
import { supabaseAdmin, roomService, isPastTtl, ROOM_TTL_MS } from '../lib/common.js'

export default async () => {
  const admin = supabaseAdmin()
  const cutoff = new Date(Date.now() - ROOM_TTL_MS).toISOString()
  const { data: candidates, error } = await admin
    .from('rooms')
    .select('id, room_code, created_at, scheduled_at, last_active_at')
    .eq('is_active', true)
    .lt('created_at', cutoff)
    .limit(500)
  if (error) {
    console.error('cleanup query failed:', error.message)
    return new Response('error', { status: 500 })
  }

  const stale = candidates.filter((r) => isPastTtl(r))
  if (!stale.length) return new Response('nothing to clean')

  let occupied = new Set()
  try {
    const live = await roomService().listRooms(stale.map((r) => r.room_code))
    occupied = new Set(live.filter((r) => r.numParticipants > 0).map((r) => r.name))
  } catch (e) {
    console.warn('listRooms failed, skip cleanup:', e?.message)
    return new Response('livekit unavailable', { status: 503 })
  }

  const ids = stale.filter((r) => !occupied.has(r.room_code)).map((r) => r.id)
  if (ids.length) await admin.from('rooms').update({ is_active: false }).in('id', ids)
  console.log(`cleanup: closed ${ids.length} room(s)`)
  return new Response(`closed ${ids.length}`)
}

export const config = { schedule: '@hourly' }
