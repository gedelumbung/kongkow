/**
 * POST /api/get-token
 * Body: { room_code, guest_id, display_name, host_secret? }
 * Response: { token, url, identity, is_host, breakout }
 *
 * breakout = { n, name, channel } bila host menempatkan peserta ini di breakout room, atau null.
 * Room-nya ditentukan server dari database, bukan dari permintaan klien.
 *
 * url = project LiveKit tempat room ini berlangsung, atau config aktif yang dipilih di /admin.
 *
 * Addendum §3.3: validasi input → ambil host_secret_hash (service role) → SHA-256(host_secret)
 * dibandingkan → terbitkan JWT LiveKit dengan identity = guest_id dan roomAdmin = isHost.
 */
import { AccessToken } from 'livekit-server-sdk'
import {
  handler, readJson, json, HttpError, normalizeCode, GUEST_ID_RE, NAME_MAX,
  getRoomPrivate, isHostSecretValid, supabaseAdmin, clearRoomMessages, isPastTtl, deleteRooms,
} from '../lib/common.js'
import { locateRoom, liveRoomExists } from '../lib/livekit.js'
import { getBreakout, getMember, clearBreakouts } from '../lib/breakout.js'
import { liveRoomName } from '../../src/lib/breakout.js'

export default handler(async (req) => {
  const body = await readJson(req)
  const code = normalizeCode(body.room_code)
  const guestId = String(body.guest_id || '')
  const name = String(body.display_name || '').trim()
  if (!GUEST_ID_RE.test(guestId)) throw new HttpError(400, 'Invalid guest_id')
  if (!name) throw new HttpError(400, 'Display name is required')
  if (name.length > NAME_MAX) throw new HttpError(400, `Display name must be at most ${NAME_MAX} characters`)

  const room = await getRoomPrivate(code)
  if (!room) throw new HttpError(404, 'Room not found')

  const isHost = isHostSecretValid(room, body.host_secret)
  // Room yang sedang berjalan tetap di project LiveKit-nya; room baru masuk ke config aktif (/admin).
  const { config: lk, participants } = await locateRoom(code)
  const count = participants.length

  // Tidak dipakai lebih dari 1 tahun → room dihapus permanen.
  if (count === 0 && isPastTtl(room)) {
    await deleteRooms(room.id)
    throw new HttpError(404, 'Room not found')
  }
  // Semua peserta sudah keluar (sesi LiveKit selesai) → chat & breakout sesi sebelumnya dihapus.
  // Cadangan untuk webhook room_finished, yang opsional.
  if (count === 0 && !(await liveRoomExists(code))) await Promise.all([clearRoomMessages(room.id), clearBreakouts(room.id)])
  // Diri sendiri tidak dihitung: peserta yang pindah room atau refresh tidak boleh ditolak saat room penuh.
  const others = participants.filter((p) => p.identity !== guestId).length
  if (!isHost && others >= room.max_participants) {
    throw new HttpError(403, `Room is full (max ${room.max_participants} participants)`)
  }

  const session = await getBreakout(room.id)
  const n = session ? (await getMember(room.id, guestId)).current_n : 0
  const assigned = session?.rooms.find((r) => r.n === n)
  const breakout = assigned ? { n, name: assigned.name, channel: assigned.key } : null

  const role = isHost ? 'host' : 'participant'
  const at = new AccessToken(lk.apiKey, lk.apiSecret, {
    identity: guestId,
    name,
    ttl: '6h',
    metadata: JSON.stringify({ role }),
  })
  at.addGrant({
    roomJoin: true,
    room: liveRoomName(code, breakout?.n),
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
    roomAdmin: isHost,
  })
  const token = await at.toJwt()

  const admin = supabaseAdmin()
  const logRow = { room_id: room.id, guest_id: guestId, display_name: name, role, livekit_config: lk.id }
  const logJoin = async () => {
    const res = await admin.from('room_participants').insert(logRow)
    if (!res.error?.message?.includes('livekit_config')) return res
    // Migrasi 004 belum dijalankan: catat tanpa kolom livekit_config
    const { livekit_config: _, ...rest } = logRow
    return admin.from('room_participants').insert(rest)
  }
  const [logRes, touchRes] = await Promise.all([
    logJoin(),
    admin.from('rooms').update({ last_active_at: new Date().toISOString() }).eq('id', room.id),
  ])
  if (logRes.error) console.warn('participant log failed:', logRes.error.message)
  if (touchRes.error) console.warn('touch room failed:', touchRes.error.message)

  return json(200, { token, url: lk.url, identity: guestId, is_host: isHost, breakout })
})

export const config = { path: '/api/get-token' }
