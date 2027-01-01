/**
 * POST /api/breakout
 * Body: { room_code, guest_id, host_secret?, action, ... }
 *
 * Semua orang : state | move { n }   (peserta hanya ke room utama atau room yang ditentukan host)
 * Khusus host : start { rooms: [nama], assignments: { identity: n }, minutes? }
 *               assign { identity, n } | timer { minutes } | announce { text } | end
 * Response: state terbaru (lihat stateFor), kecuali announce.
 */
import { randomUUID } from 'node:crypto'
import { handler, readJson, json, HttpError, normalizeCode, getRoomPrivate, isHostSecretValid, supabaseAdmin, GUEST_ID_RE, NAME_MAX } from '../lib/common.js'
import { locateRoom } from '../lib/livekit.js'
import { getBreakout, getMember, saveMember, clearBreakouts, notify, dbError } from '../lib/breakout.js'
import { MAX_BREAKOUTS, MAX_BREAKOUT_MINUTES, BREAKOUT_NAME_MAX, ANNOUNCEMENT_MAX } from '../../src/lib/breakout.js'

const SYNC = { type: 'sync' }

const isHostParticipant = (p) => {
  try {
    return JSON.parse(p.metadata || '{}').role === 'host'
  } catch {
    return false
  }
}

/** n yang sah untuk sesi ini: 0 (room utama) atau salah satu breakout. */
function targetRoom(value, breakout) {
  if (value !== 0 && !breakout.rooms.some((r) => r.n === value)) throw new HttpError(400, 'Unknown breakout room')
  return value
}

function endsAt(minutes) {
  if (minutes === null || minutes === undefined || minutes === 0) return null
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_BREAKOUT_MINUTES) {
    throw new HttpError(400, `Timer must be between 1 and ${MAX_BREAKOUT_MINUTES} minutes`)
  }
  return new Date(Date.now() + minutes * 60_000).toISOString()
}

function parseIdentity(value) {
  const id = String(value || '')
  if (!GUEST_ID_RE.test(id)) throw new HttpError(400, 'Invalid identity')
  return id
}

async function stateFor({ room, code, guestId, isHost }) {
  const breakout = await getBreakout(room.id)
  const base = { now: new Date().toISOString(), active: !!breakout, current: 0, assigned: 0 }
  if (!breakout) return base
  const me = await getMember(room.id, guestId)
  const state = {
    ...base,
    ends_at: breakout.ends_at,
    rooms: breakout.rooms.map(({ n, name }) => ({ n, name })),
    current: me.current_n,
    assigned: me.assigned_n,
  }
  if (!isHost) return state

  const [{ participants }, members] = await Promise.all([
    locateRoom(code),
    supabaseAdmin().from('room_breakout_members').select('guest_id, current_n').eq('room_id', room.id),
  ])
  if (members.error) throw dbError('members', members.error)
  const where = new Map(members.data.map((m) => [m.guest_id, m.current_n]))
  state.people = participants
    .map((p) => ({ identity: p.identity, name: p.name || 'Guest', n: where.get(p.identity) || 0, is_host: isHostParticipant(p) }))
    .sort((a, b) => a.name.localeCompare(b.name))
  return state
}

async function start(ctx, body) {
  const names = Array.isArray(body.rooms) ? body.rooms : []
  if (names.length < 1 || names.length > MAX_BREAKOUTS) throw new HttpError(400, `Choose between 1 and ${MAX_BREAKOUTS} breakout rooms`)
  const rooms = names.map((name, i) => ({
    n: i + 1,
    name: String(name || '').trim().slice(0, BREAKOUT_NAME_MAX) || `Room ${i + 1}`,
    key: randomUUID(),
  }))
  const entries = Object.entries(body.assignments || {})
  if (entries.length > 200) throw new HttpError(400, 'Too many assignments')
  const members = entries
    .map(([id, n]) => ({ guest_id: parseIdentity(id), n: targetRoom(n, { rooms }) }))
    .filter((m) => m.n > 0)
    .map((m) => ({ room_id: ctx.room.id, guest_id: m.guest_id, assigned_n: m.n, current_n: m.n }))
  const ends_at = endsAt(body.minutes)

  if (await getBreakout(ctx.room.id)) throw new HttpError(409, 'Breakout rooms are already open')
  await clearBreakouts(ctx.room.id) // sisa sesi yang waktunya sudah habis
  const db = supabaseAdmin()
  const { error } = await db.from('room_breakouts').insert({ room_id: ctx.room.id, rooms, ends_at })
  if (error) throw dbError('start breakout', error)
  if (members.length) {
    const res = await db.from('room_breakout_members').insert(members)
    if (res.error) {
      await clearBreakouts(ctx.room.id)
      throw dbError('assign breakout', res.error)
    }
  }
}

export default handler(async (req) => {
  const body = await readJson(req)
  const code = normalizeCode(body.room_code)
  const guestId = parseIdentity(body.guest_id)
  const action = String(body.action || '')
  const room = await getRoomPrivate(code)
  if (!room) throw new HttpError(404, 'Room not found')
  const isHost = isHostSecretValid(room, body.host_secret)
  const ctx = { room, code, guestId, isHost }

  if (action === 'state') return json(200, await stateFor(ctx))
  if (!isHost && action !== 'move') throw new HttpError(403, 'Only the host can do this')

  if (action === 'start') {
    await start(ctx, body)
    await notify(await locateRoom(code), SYNC)
    return json(200, await stateFor(ctx))
  }
  if (action === 'end') {
    await clearBreakouts(room.id)
    await notify(await locateRoom(code), SYNC)
    return json(200, await stateFor(ctx))
  }

  const breakout = await getBreakout(room.id)
  if (!breakout) throw new HttpError(409, 'Breakout rooms are closed')

  switch (action) {
    case 'move': {
      const n = targetRoom(body.n, breakout)
      if (!isHost && n !== 0 && n !== (await getMember(room.id, guestId)).assigned_n) {
        throw new HttpError(403, 'You are not assigned to this breakout room')
      }
      await saveMember(room.id, guestId, { current_n: n })
      break
    }
    case 'assign': {
      const identity = parseIdentity(body.identity)
      const n = targetRoom(body.n, breakout)
      await saveMember(room.id, identity, { assigned_n: n, current_n: n })
      await notify(await locateRoom(code), SYNC, [identity])
      break
    }
    case 'timer': {
      const { error } = await supabaseAdmin().from('room_breakouts').update({ ends_at: endsAt(body.minutes) }).eq('room_id', room.id)
      if (error) throw dbError('breakout timer', error)
      await notify(await locateRoom(code), SYNC)
      break
    }
    case 'announce': {
      const text = String(body.text || '').trim().slice(0, ANNOUNCEMENT_MAX)
      if (!text) throw new HttpError(400, 'Message is required')
      const from = String(body.from || '').trim().slice(0, NAME_MAX) || 'Host'
      await notify(await locateRoom(code), { type: 'announce', text, from })
      return json(200, { ok: true })
    }
    default:
      throw new HttpError(400, 'Unknown action')
  }
  return json(200, await stateFor(ctx))
})

export const config = { path: '/api/breakout' }
