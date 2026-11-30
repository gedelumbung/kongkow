/**
 * POST /api/get-token
 * Body: { room_code, guest_id, display_name, host_secret? }
 * Response: { token, url, identity, is_host }
 *
 * Addendum §3.3: validasi input → ambil host_secret_hash (service role) → SHA-256(host_secret)
 * dibandingkan → terbitkan JWT LiveKit dengan identity = guest_id dan roomAdmin = isHost.
 */
import { AccessToken } from 'livekit-server-sdk'
import {
  handler, readJson, json, env, HttpError, normalizeCode, GUEST_ID_RE, NAME_MAX,
  getRoomPrivate, isHostSecretValid, liveParticipantCount, supabaseAdmin,
  liveRoomExists, clearRoomMessages, isPastTtl, deleteRooms,
} from '../lib/common.js'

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
  const count = await liveParticipantCount(code)

  // Tidak dipakai lebih dari 1 tahun → room dihapus permanen.
  if (count === 0 && isPastTtl(room)) {
    await deleteRooms(room.id)
    throw new HttpError(404, 'Room not found')
  }
  // Semua peserta sudah keluar (sesi LiveKit selesai) → chat sesi sebelumnya dihapus.
  // Cadangan untuk webhook room_finished, yang opsional.
  if (count === 0 && !(await liveRoomExists(code))) await clearRoomMessages(room.id)
  if (!isHost && count >= room.max_participants) {
    throw new HttpError(403, `Room is full (max ${room.max_participants} participants)`)
  }

  const role = isHost ? 'host' : 'participant'
  const at = new AccessToken(env('LIVEKIT_API_KEY'), env('LIVEKIT_API_SECRET'), {
    identity: guestId,
    name,
    ttl: '6h',
    metadata: JSON.stringify({ role }),
  })
  at.addGrant({
    roomJoin: true,
    room: code,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
    roomAdmin: isHost,
  })
  const token = await at.toJwt()

  const admin = supabaseAdmin()
  const [logRes, touchRes] = await Promise.all([
    admin.from('room_participants').insert({ room_id: room.id, guest_id: guestId, display_name: name, role }),
    admin.from('rooms').update({ last_active_at: new Date().toISOString() }).eq('id', room.id),
  ])
  if (logRes.error) console.warn('participant log failed:', logRes.error.message)
  if (touchRes.error) console.warn('touch room failed:', touchRes.error.message)

  return json(200, { token, url: env('LIVEKIT_URL'), identity: guestId, is_host: isHost })
})

export const config = { path: '/api/get-token' }
