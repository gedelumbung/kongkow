/**
 * POST /api/room-presence
 * Body: { room_code, guest_id? }
 * Response: { count, max, full, participants: [{ name, color, is_host }] }
 *
 * Untuk layar Pre-Join ("Raka and Nadia are in this call"), seperti Google Meet.
 * Hanya nama tampilan + warna avatar yang dikirim — identity (guest_id) peserta lain
 * tidak pernah dibocorkan, karena identity yang sama bisa dipakai untuk "menendang" mereka.
 */
import { handler, readJson, json, normalizeCode, getRoomPrivate, roomService, HttpError, GUEST_ID_RE } from '../lib/common.js'
import { avatarColor } from '../../src/lib/avatar.js'

const MAX_LISTED = 8

const isHost = (p) => {
  try {
    return JSON.parse(p.metadata || '{}').role === 'host'
  } catch {
    return false
  }
}

export default handler(async (req) => {
  const body = await readJson(req)
  const code = normalizeCode(body.room_code)
  const self = GUEST_ID_RE.test(String(body.guest_id || '')) ? String(body.guest_id) : null

  const room = await getRoomPrivate(code)
  if (!room) throw new HttpError(404, 'Room not found')

  let list = []
  try {
    list = await roomService().listParticipants(code)
  } catch {
    list = [] // sesi LiveKit belum ada → belum ada yang join
  }
  const others = list.filter((p) => p.identity !== self)
  // Host dulu, lalu urutan join
  others.sort((a, b) => isHost(b) - isHost(a) || Number(a.joinedAt || 0) - Number(b.joinedAt || 0))

  return json(200, {
    count: others.length,
    max: room.max_participants,
    full: list.length >= room.max_participants,
    participants: others.slice(0, MAX_LISTED).map((p) => ({
      name: p.name || 'Guest',
      color: avatarColor(p.identity),
      is_host: isHost(p),
    })),
  })
})

export const config = { path: '/api/room-presence' }
