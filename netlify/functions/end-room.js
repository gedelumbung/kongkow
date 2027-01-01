/**
 * POST /api/end-room   (Addendum §5 — "Akhiri Rapat untuk Semua")
 * Body: { room_code, host_secret }
 * deleteRoom di LiveKit (memutus semua peserta, termasuk di breakout room) + hapus chat. Link room tetap berlaku dan bisa dipakai lagi.
 */
import { handler, readJson, json, requireHost, clearRoomMessages } from '../lib/common.js'
import { usableConfigs, roomService } from '../lib/livekit.js'
import { clearBreakouts } from '../lib/breakout.js'
import { allLiveRoomNames } from '../../src/lib/breakout.js'

export default handler(async (req) => {
  const { code, room } = await requireHost(await readJson(req))
  await Promise.all([clearRoomMessages(room.id), clearBreakouts(room.id)])
  // Akhiri di semua project LiveKit; room biasanya hanya ada di salah satunya.
  await Promise.all(
    usableConfigs().flatMap((cfg) =>
      allLiveRoomNames(code).map((name) =>
        roomService(cfg)
          .deleteRoom(name)
          .catch(() => {}), // room LiveKit tidak ada di project ini
      ),
    ),
  )
  return json(200, { ok: true })
})

export const config = { path: '/api/end-room' }
