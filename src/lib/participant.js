import { ConnectionQuality } from 'livekit-client'

export function participantRole(p) {
  try {
    return JSON.parse(p?.metadata || '{}').role || 'participant'
  } catch {
    return 'participant'
  }
}

export const isHostParticipant = (p) => participantRole(p) === 'host'

export function initials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '?'
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase()
}

const AVATAR_COLORS = ['#0f766e', '#7c3aed', '#c2410c', '#0369a1', '#be185d', '#4d7c0f', '#b45309', '#4338ca']
export function avatarColor(seed = '') {
  let h = 0
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return AVATAR_COLORS[h % AVATAR_COLORS.length]
}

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
