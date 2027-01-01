import { DataPacket_Kind } from 'livekit-server-sdk'
import { HttpError, supabaseAdmin } from './common.js'
import { roomService } from './livekit.js'
import { BREAKOUT_TOPIC } from '../../src/lib/breakout.js'

const isMissingTable = (e) => e?.code === '42P01' || e?.code === 'PGRST205'

export function dbError(what, error) {
  console.error(`${what}:`, error.code, error.message)
  if (isMissingTable(error)) return new HttpError(500, 'Breakout rooms are not set up. Did you run 005_breakout_rooms.sql?')
  return new HttpError(500, 'Could not read or save breakout rooms')
}

/** Sesi breakout yang masih berjalan, atau null. Sesi yang waktunya habis dianggap selesai. */
export async function getBreakout(roomId) {
  const { data, error } = await supabaseAdmin().from('room_breakouts').select('rooms, ends_at').eq('room_id', roomId).maybeSingle()
  if (error) {
    // Migrasi 005 belum dijalankan → meeting biasa tetap jalan. Error lain harus gagal: kalau dianggap
    // "tidak ada breakout", semua peserta akan ditarik ke room utama.
    if (isMissingTable(error)) return null
    throw dbError('getBreakout', error)
  }
  if (!data || (data.ends_at && new Date(data.ends_at).getTime() <= Date.now())) return null
  return data
}

export async function getMember(roomId, guestId) {
  const { data, error } = await supabaseAdmin()
    .from('room_breakout_members')
    .select('assigned_n, current_n')
    .eq('room_id', roomId)
    .eq('guest_id', guestId)
    .maybeSingle()
  if (error) throw dbError('getMember', error)
  return data || { assigned_n: 0, current_n: 0 }
}

export async function saveMember(roomId, guestId, values) {
  const { error } = await supabaseAdmin()
    .from('room_breakout_members')
    .upsert({ room_id: roomId, guest_id: guestId, ...values })
  if (error) throw dbError('saveMember', error)
}

/** Akhiri sesi breakout (baris anggota ikut terhapus lewat ON DELETE CASCADE). */
export async function clearBreakouts(roomIds) {
  const ids = [].concat(roomIds).filter(Boolean)
  if (!ids.length) return
  const { error } = await supabaseAdmin().from('room_breakouts').delete().in('room_id', ids)
  if (error && !isMissingTable(error)) throw dbError('clearBreakouts', error)
}

/**
 * Kirim data packet dari server ke semua room meeting ini. Paket dari server tidak punya pengirim di sisi
 * klien, jadi tidak bisa dipalsukan peserta. Gagal kirim tidak fatal: klien juga mengecek berkala.
 */
export async function notify({ config, rooms }, message, identities) {
  const data = new TextEncoder().encode(JSON.stringify(message))
  const options = { topic: BREAKOUT_TOPIC, ...(identities ? { destinationIdentities: identities } : {}) }
  await Promise.all(
    [...rooms.keys()].map((name) =>
      roomService(config)
        .sendData(name, data, DataPacket_Kind.RELIABLE, options)
        .catch((e) => console.warn(`breakout notify (${name}):`, e?.message)),
    ),
  )
}
