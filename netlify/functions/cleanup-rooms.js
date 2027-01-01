/**
 * Scheduled Function (tiap jam):
 * 1. Hapus chat room yang sesi LiveKit-nya sudah selesai (semua peserta keluar).
 * 2. Hapus sesi breakout yang tertinggal dari meeting yang sudah selesai.
 * 3. Hapus permanen room yang tidak dipakai lebih dari 1 tahun dan sedang kosong.
 */
import { supabaseAdmin, clearRoomMessages, isPastTtl, deleteRooms, ROOM_TTL_MS } from '../lib/common.js'
import { liveRoomCodes } from '../lib/livekit.js'
import { clearBreakouts } from '../lib/breakout.js'

async function purgeChats(admin) {
  const { data, error } = await admin.from('room_messages').select('room_id, rooms!inner(room_code)').limit(5000)
  if (error) throw new Error(`chat purge query failed: ${error.message}`)
  const byCode = new Map(data.map((m) => [m.rooms.room_code, m.room_id]))
  const live = await liveRoomCodes([...byCode.keys()])
  const ids = [...byCode].filter(([code]) => !live.has(code)).map(([, id]) => id)
  await clearRoomMessages(ids)
  return ids.length
}

/** Sesi breakout yang meeting-nya sudah selesai. */
async function purgeBreakouts(admin) {
  const { data, error } = await admin.from('room_breakouts').select('room_id, rooms!inner(room_code)').limit(5000)
  if (error) return console.warn('breakout purge query failed:', error.message) // mis. migrasi 005 belum dijalankan
  const live = await liveRoomCodes(data.map((b) => b.rooms.room_code))
  await clearBreakouts(data.filter((b) => !live.has(b.rooms.room_code)).map((b) => b.room_id))
}

async function deleteStaleRooms(admin) {
  // created_at < cutoff hanya penyaring awal; isPastTtl juga memperhitungkan scheduled_at & last_active_at.
  const cutoff = new Date(Date.now() - ROOM_TTL_MS).toISOString()
  const { data, error } = await admin
    .from('rooms')
    .select('id, room_code, created_at, scheduled_at, last_active_at')
    .lt('created_at', cutoff)
    .limit(500)
  if (error) throw new Error(`stale room query failed: ${error.message}`)
  const stale = data.filter((r) => isPastTtl(r))
  const live = await liveRoomCodes(stale.map((r) => r.room_code))
  const ids = stale.filter((r) => !live.has(r.room_code)).map((r) => r.id)
  await deleteRooms(ids)
  return ids.length
}

export default async () => {
  const admin = supabaseAdmin()
  try {
    const chats = await purgeChats(admin)
    await purgeBreakouts(admin)
    const rooms = await deleteStaleRooms(admin)
    console.log(`cleanup: cleared chat of ${chats} room(s), deleted ${rooms} stale room(s)`)
    return new Response(`chats ${chats}, rooms ${rooms}`)
  } catch (e) {
    console.error('cleanup failed:', e?.message)
    return new Response('error', { status: 500 })
  }
}

export const config = { schedule: '@hourly' }
