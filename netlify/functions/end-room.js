/**
 * POST /api/end-room   (Addendum §5 — "Akhiri Rapat untuk Semua")
 * Body: { room_code, host_secret }
 * deleteRoom di LiveKit (memutus semua peserta) + hapus chat. Link room tetap berlaku dan bisa dipakai lagi.
 */
import { handler, readJson, json, requireHost, clearRoomMessages } from '../lib/common.js'
import { usableConfigs, roomService } from '../lib/livekit.js'

export default handler(async (req) => {
  const { code, room } = await requireHost(await readJson(req))
  await clearRoomMessages(room.id)
  // Akhiri di semua project LiveKit; room biasanya hanya ada di salah satunya.
  await Promise.all(
    usableConfigs().map((cfg) =>
      roomService(cfg)
        .deleteRoom(code)
        .catch(() => {}), // room LiveKit tidak ada di project ini
    ),
  )
  return json(200, { ok: true })
})

export const config = { path: '/api/end-room' }
