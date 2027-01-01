/**
 * POST /api/livekit-webhook  (opsional)
 * Daftarkan URL ini di LiveKit Cloud > Settings > Webhooks (atau `webhook.urls` pada livekit.yaml)
 * agar room_participants.left_at terisi dan chat langsung dihapus saat semua peserta keluar (room_finished).
 */
import { handler, json, HttpError, supabaseAdmin, clearRoomMessages } from '../lib/common.js'
import { receiveWebhook, liveRoomExists } from '../lib/livekit.js'
import { clearBreakouts } from '../lib/breakout.js'
import { baseCode } from '../../src/lib/breakout.js'

export default handler(async (req) => {
  if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed')
  // Daftarkan webhook yang sama di setiap project LiveKit; tanda tangannya dicocokkan dengan semua kunci.
  const event = await receiveWebhook(await req.text(), req.headers.get('authorization') || undefined)
  if (!['participant_left', 'room_finished'].includes(event.event) || !event.room?.name) return json(200, { ok: true })

  const code = baseCode(event.room.name) // breakout room dicatat pada room utamanya
  const admin = supabaseAdmin()
  const { data: room } = await admin.from('rooms').select('id').eq('room_code', code).maybeSingle()
  if (!room) return json(200, { ok: true })

  const finished = event.event === 'room_finished'
  // Satu breakout (atau room utama) tutup, tapi meeting-nya masih berjalan di room lain.
  // Room juga bisa sudah dibuka lagi di project lain setelah config aktif diganti.
  if (finished && (await liveRoomExists(code))) return json(200, { ok: true })

  let q = admin.from('room_participants').update({ left_at: new Date().toISOString() }).eq('room_id', room.id).is('left_at', null)
  if (!finished) {
    q = q.eq('guest_id', event.participant?.identity || '')
    // Saat pindah room, join berikutnya sudah tercatat sebelum room lama ditinggalkan: jangan ikut ditutup.
    const joinedAt = Number(event.participant?.joinedAt || 0)
    if (joinedAt) q = q.lte('joined_at', new Date((joinedAt + 1) * 1000).toISOString())
  }
  await q
  if (finished) await Promise.all([clearRoomMessages(room.id), clearBreakouts(room.id)])
  return json(200, { ok: true })
})

export const config = { path: '/api/livekit-webhook' }
