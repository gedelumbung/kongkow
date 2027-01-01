/**
 * POST /api/moderate   (khusus host — PRD §4.5)
 * Body: { room_code, host_secret, action: 'mute'|'mute_all'|'stop_share'|'kick', identity?, breakout? }
 * breakout = nomor breakout room tempat host berada (0 / kosong = room utama).
 */
import { TrackSource } from 'livekit-server-sdk'
import { handler, readJson, json, HttpError, requireHost } from '../lib/common.js'
import { locateRoom, roomService } from '../lib/livekit.js'
import { liveRoomName, MAX_BREAKOUTS } from '../../src/lib/breakout.js'

const MIC = [TrackSource.MICROPHONE]
const SCREEN = [TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO]

async function muteSources(svc, code, participant, sources) {
  const targets = (participant.tracks || []).filter((t) => sources.includes(t.source) && !t.muted)
  await Promise.all(targets.map((t) => svc.mutePublishedTrack(code, participant.identity, t.sid, true)))
  return targets.length
}

const isHostParticipant = (p) => {
  try {
    return JSON.parse(p.metadata || '{}').role === 'host'
  } catch {
    return false
  }
}

export default handler(async (req) => {
  const body = await readJson(req)
  const { code } = await requireHost(body)
  const n = body.breakout ?? 0
  if (!Number.isInteger(n) || n < 0 || n > MAX_BREAKOUTS) throw new HttpError(400, 'Invalid breakout room')
  const name = liveRoomName(code, n)
  const action = String(body.action || '')
  const identity = body.identity ? String(body.identity) : null
  const svc = roomService((await locateRoom(code)).config)
  const needIdentity = () => {
    if (!identity) throw new HttpError(400, 'identity is required')
    return identity
  }

  switch (action) {
    case 'mute': {
      const p = await svc.getParticipant(name, needIdentity())
      return json(200, { ok: true, muted: await muteSources(svc, name, p, MIC) })
    }
    case 'mute_all': {
      const list = await svc.listParticipants(name)
      const counts = await Promise.all(list.filter((p) => !isHostParticipant(p)).map((p) => muteSources(svc, name, p, MIC)))
      return json(200, { ok: true, muted: counts.reduce((a, b) => a + b, 0) })
    }
    case 'stop_share': {
      const p = await svc.getParticipant(name, needIdentity())
      return json(200, { ok: true, muted: await muteSources(svc, name, p, SCREEN) })
    }
    case 'kick': {
      await svc.removeParticipant(name, needIdentity())
      return json(200, { ok: true })
    }
    default:
      throw new HttpError(400, 'Unknown action')
  }
})

export const config = { path: '/api/moderate' }
