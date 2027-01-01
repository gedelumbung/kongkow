/** Aturan breakout room yang dipakai bersama oleh browser dan Netlify Functions. */
export const MAX_BREAKOUTS = 8
export const MAX_BREAKOUT_MINUTES = 180
export const BREAKOUT_NAME_MAX = 40
export const ANNOUNCEMENT_MAX = 300
/** Topic data packet LiveKit dari server. */
export const BREAKOUT_TOPIC = 'kongkow-breakout'

/** Nama room LiveKit; n = 0 adalah room utama. */
export const liveRoomName = (code, n = 0) => (n ? `${code}--b${n}` : code)
/** Semua nama room LiveKit yang mungkin dipakai satu meeting. */
export const allLiveRoomNames = (code) => Array.from({ length: MAX_BREAKOUTS + 1 }, (_, n) => liveRoomName(code, n))
/** Kebalikan liveRoomName: room_code dari nama room LiveKit. */
export const baseCode = (name) => String(name || '').replace(/--b\d+$/, '')

/** Bagi daftar identity secara acak dan merata ke room 1..count. */
export function shuffleInto(identities, count) {
  const list = [...identities]
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  return Object.fromEntries(list.map((id, i) => [id, (i % count) + 1]))
}
