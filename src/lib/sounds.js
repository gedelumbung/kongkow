import { ref, watch } from 'vue'

/**
 * Notification sounds synthesized with the Web Audio API (no audio files to download).
 *  - join    : rising two-note chime
 *  - leave   : falling two-note chime
 *  - message : short soft "pop"
 */
const KEY = 'kongkow_sounds'
let stored = null
try {
  stored = localStorage.getItem(KEY)
} catch {}

export const soundsEnabled = ref(stored !== 'off')
watch(soundsEnabled, (on) => {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off')
  } catch {}
})

let ctx = null
function audioContext() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return null
    ctx = new AC()
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {})
  return ctx
}

/** Call from a user gesture (e.g. the Join button) so later sounds may autoplay. */
export function unlockSounds() {
  audioContext()
}

/** After a refresh-rejoin there is no gesture yet: unlock on the first click/key press. */
export function unlockOnFirstGesture() {
  const once = () => {
    audioContext()
    window.removeEventListener('pointerdown', once)
    window.removeEventListener('keydown', once)
  }
  window.addEventListener('pointerdown', once)
  window.addEventListener('keydown', once)
  return once
}

function tone(c, freq, start, duration, { type = 'sine', gain = 0.14 } = {}) {
  const osc = c.createOscillator()
  const amp = c.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, start)
  amp.gain.setValueAtTime(0.0001, start)
  amp.gain.exponentialRampToValueAtTime(gain, start + 0.015)
  amp.gain.exponentialRampToValueAtTime(0.0001, start + duration)
  osc.connect(amp).connect(c.destination)
  osc.start(start)
  osc.stop(start + duration + 0.05)
}

// Throttle per sound so a burst (e.g. 10 people joining at once) plays only once.
const lastPlayed = {}
function play(name, notes, { force = false } = {}) {
  if (!soundsEnabled.value && !force) return
  const now = performance.now()
  if (now - (lastPlayed[name] || 0) < 700) return
  lastPlayed[name] = now
  const c = audioContext()
  if (!c) return
  const run = () => {
    const t = c.currentTime + 0.01
    for (const [freq, offset, duration, opts] of notes) tone(c, freq, t + offset, duration, opts)
  }
  if (c.state === 'running') return run()
  // Context sempat di-suspend (mis. tab di background): bunyikan begitu resume berhasil.
  c.resume().then(() => c.state === 'running' && run(), () => {})
}

export const playJoin = () =>
  play('join', [
    [659.25, 0, 0.2], // E5
    [987.77, 0.11, 0.32], // B5
  ])

export const playLeave = () =>
  play('leave', [
    [783.99, 0, 0.2], // G5
    [523.25, 0.11, 0.34], // C5
  ])

export const playMessage = () =>
  play('message', [
    [1046.5, 0, 0.1, { type: 'triangle', gain: 0.11 }], // C6
    [1567.98, 0.06, 0.16, { type: 'triangle', gain: 0.09 }], // G6
  ])

/** Short preview when the user turns sounds back on. */
export const previewSound = () => play('preview', [[880, 0, 0.18, { type: 'triangle', gain: 0.1 }]], { force: true })
