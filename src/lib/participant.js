import { ConnectionQuality } from 'livekit-client'

export function participantRole(p) {
  try {
    return JSON.parse(p?.metadata || '{}').role || 'participant'
  } catch {
    return 'participant'
  }
}

export const isHostParticipant = (p) => participantRole(p) === 'host'

export { initials, avatarColor } from './avatar'

/** Indikator kualitas jaringan PRD §4.2: Baik / Sedang / Buruk */
export function qualityInfo(q) {
  switch (q) {
    case ConnectionQuality.Excellent:
      return { label: 'Good', bars: 3, color: 'text-emerald-400' }
    case ConnectionQuality.Good:
      return { label: 'Fair', bars: 2, color: 'text-amber-400' }
    case ConnectionQuality.Poor:
    case ConnectionQuality.Lost:
      return { label: 'Poor', bars: 1, color: 'text-red-400' }
    default:
      return { label: 'Measuring…', bars: 0, color: 'text-slate-400' }
  }
}
