import { supabase } from './supabase'
import { getGuestId, getHostSecret, generateHostSecret, sha256Hex, rememberHostedRoom } from '../composables/useGuest'

export const ROOM_CODE_RE = /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/
export const DEFAULT_TITLE = 'KongKow Room'
const LETTERS = 'abcdefghijklmnopqrstuvwxyz'

function randomLetters(n) {
  const buf = new Uint32Array(n)
  crypto.getRandomValues(buf)
  return Array.from(buf, (x) => LETTERS[x % LETTERS.length]).join('')
}

/** Format xxx-yyyy-zzz (PRD §4.1) */
export const generateRoomCode = () => `${randomLetters(3)}-${randomLetters(4)}-${randomLetters(3)}`

/** Terima kode mentah atau tautan undangan; kembalikan kode atau null. */
export function parseRoomInput(input) {
  const m = String(input || '').toLowerCase().match(/[a-z]{3}-[a-z]{4}-[a-z]{3}/)
  return m ? m[0] : null
}

export const inviteLink = (code) => `${window.location.origin}/room/${code}`

/**
 * Host Flow (Addendum §2.1): buat host_secret, simpan hanya SHA-256-nya di Supabase,
 * simpan secret aslinya di localStorage browser pembuat.
 */
export async function createRoom({ title, description = null, scheduledAt = null, maxParticipants = 25 } = {}) {
  if (!supabase) throw new Error('Supabase is not configured')
  const secret = generateHostSecret()
  const hash = await sha256Hex(secret)
  const cleanTitle = (title || '').trim().slice(0, 150) || DEFAULT_TITLE

  for (let attempt = 0; attempt < 5; attempt++) {
    const row = {
      room_code: generateRoomCode(),
      title: cleanTitle,
      description: description?.trim() || null,
      host_secret_hash: hash,
      max_participants: maxParticipants,
      scheduled_at: scheduledAt,
    }
    // return=minimal: anon tidak punya hak SELECT pada tabel rooms
    const { error } = await supabase.from('rooms').insert(row)
    if (!error) {
      rememberHostedRoom(row, secret)
      return row
    }
    if (error.code !== '23505') throw new Error(error.message) // selain bentrok kode unik
  }
  throw new Error('Could not generate a unique room code, please try again')
}

export async function getRoom(code) {
  const { data, error } = await supabase.rpc('get_room', { p_code: code })
  if (error) throw new Error(error.message)
  return data?.[0] || null
}

/** Panggil Netlify Function di /api/<path> */
export async function api(path, body) {
  let res
  try {
    res = await fetch(`/api/${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch {
    throw new Error('Could not reach the server')
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = new Error(data.error || `Server error (${res.status})`)
    err.status = res.status
    throw err
  }
  return data
}

export const fetchToken = (code, displayName) =>
  api('get-token', {
    room_code: code,
    guest_id: getGuestId(),
    display_name: displayName,
    host_secret: getHostSecret(code) || undefined,
  })

/** breakout = nomor breakout room tempat host berada (0 = room utama). */
export const moderate = (code, action, identity, breakout = 0) =>
  api('moderate', { room_code: code, host_secret: getHostSecret(code), action, identity, breakout })

export const breakoutApi = (code, action, data = {}) =>
  api('breakout', { ...data, room_code: code, guest_id: getGuestId(), host_secret: getHostSecret(code) || undefined, action })

export const endRoom = (code) => api('end-room', { room_code: code, host_secret: getHostSecret(code) })

/** Siapa saja yang sedang ada di call (untuk Pre-Join). */
export const fetchPresence = (code) => api('room-presence', { room_code: code, guest_id: getGuestId() })
