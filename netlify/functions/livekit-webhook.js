/**
 * POST /api/livekit-webhook  (opsional)
 * Daftarkan URL ini di LiveKit Cloud > Settings > Webhooks (atau `webhook.urls` pada livekit.yaml)
 * agar room_participants.left_at terisi dan chat langsung dihapus saat semua peserta keluar (room_finished).
 */
import { handler, json, HttpError, supabaseAdmin, clearRoomMessages } from '../lib/common.js'
import { receiveWebhook, liveRoomExists } from '../lib/livekit.js'

export default handler(async (req) => {
  if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed')
  // Daftarkan webhook yang sama di setiap project LiveKit; tanda tangannya dicocokkan dengan semua kunci.
  const event = await receiveWebhook(await req.text(), req.headers.get('authorization') || undefined)
  if (!['participant_left', 'room_finished'].includes(event.event) || !event.room?.name) return json(200, { ok: true })

  const admin = supabaseAdmin()
  const { data: room } = await admin.from('rooms').select('id').eq('room_code', event.room.name).maybeSingle()
  if (!room) return json(200, { ok: true })

  let q = admin.from('room_participants').update({ left_at: new Date().toISOString() }).eq('room_id', room.id).is('left_at', null)
  if (event.event === 'participant_left') q = q.eq('guest_id', event.participant?.identity || '')
  await q
  // Room bisa saja sudah dibuka lagi di project lain setelah config aktif diganti.
  if (event.event === 'room_finished' && !(await liveRoomExists(event.room.name))) await clearRoomMessages(room.id)
  return json(200, { ok: true })
})

export const config = { path: '/api/livekit-webhook' }
