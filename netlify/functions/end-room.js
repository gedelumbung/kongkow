/**
 * POST /api/end-room   (Addendum §5 — "Akhiri Rapat untuk Semua")
 * Body: { room_code, host_secret }
 * Set is_active = false (service role) lalu deleteRoom di LiveKit (memutus semua peserta).
 */
import { handler, readJson, json, requireHost, deactivateRoom, roomService } from '../lib/common.js'

export default handler(async (req) => {
  const { code, room } = await requireHost(await readJson(req))
  await deactivateRoom(room.id)
  try {
    await roomService().deleteRoom(code)
  } catch (e) {
    console.warn('deleteRoom:', e?.message) // room LiveKit mungkin sudah tidak ada
  }
  return json(200, { ok: true })
})

export const config = { path: '/api/end-room' }
