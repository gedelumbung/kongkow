import { ref, shallowRef, computed, markRaw } from 'vue'
import { Room, RoomEvent, Track, VideoPresets, DisconnectReason } from 'livekit-client'
import { backgroundMode, backgroundSupported, applyBackground } from '../lib/background'

/** Opsi screen share PRD §4.3: 1080p @ 15fps, content hint "detail" agar teks/kode tajam. */
const SCREEN_CAPTURE = {
  audio: true,
  systemAudio: 'include',
  selfBrowserSurface: 'exclude',
  surfaceSwitching: 'include',
  resolution: { width: 1920, height: 1080, frameRate: 15 },
  contentHint: 'detail',
}
const SCREEN_PUBLISH = { videoEncoding: { maxBitrate: 2_500_000, maxFramerate: 15 } }

/**
 * Pembungkus LiveKit Room yang ramah Vue.
 * Objek LiveKit tidak dijadikan reactive (markRaw); perubahan dipropagasikan lewat counter `version`.
 */
export function useMeeting({ onLocalForcedMute, onLocalForcedStopShare, onParticipantJoined, onParticipantLeft, onBackgroundError, onServerData, onReconnected } = {}) {
  let room = null
  const roomRef = shallowRef(null)
  const version = ref(0)
  const participants = shallowRef([])
  const state = ref('idle') // idle | connecting | connected | reconnecting | disconnected
  const disconnectReason = ref(null)
  const canPlayAudio = ref(true)
  const micOn = ref(false)
  const camOn = ref(false)
  const sharing = ref(false)
  const lastSpoke = new Map() // identity -> timestamp
  const shareSeenAt = new Map() // trackSid -> timestamp (urutan screen share)
  let selfToggling = false
  let ready = false // abaikan peserta yang sudah ada saat kita baru connect
  let audioContainer = null

  function sync() {
    if (!room) return
    const lp = room.localParticipant
    participants.value = [lp, ...room.remoteParticipants.values()]
    micOn.value = lp.isMicrophoneEnabled
    camOn.value = lp.isCameraEnabled
    sharing.value = lp.isScreenShareEnabled
    version.value++
  }

  /** Daftar screen share aktif, terbaru di depan. */
  const screenShares = computed(() => {
    version.value // dependency
    const out = []
    for (const p of participants.value) {
      const pub = p.getTrackPublication(Track.Source.ScreenShare)
      if (!pub || pub.isMuted) continue
      if (!p.isLocal && !pub.track) continue
      if (!shareSeenAt.has(pub.trackSid)) shareSeenAt.set(pub.trackSid, Date.now())
      out.push({ participant: p, publication: pub, key: `screen:${p.identity}`, since: shareSeenAt.get(pub.trackSid) })
    }
    return out.sort((a, b) => b.since - a.since)
  })

  function attachAudio(track) {
    if (track.kind !== Track.Kind.Audio) return
    const el = track.attach()
    el.setAttribute('data-kongkow-audio', '')
    audioContainer?.appendChild(el)
  }

  function bindEvents() {
    const bump = () => sync()
    room
      .on(RoomEvent.ParticipantConnected, (p) => {
        if (ready) onParticipantJoined?.(p)
        sync()
      })
      .on(RoomEvent.ParticipantDisconnected, (p) => {
        if (ready) onParticipantLeft?.(p)
        sync()
      })
      .on(RoomEvent.TrackPublished, bump)
      .on(RoomEvent.TrackUnpublished, bump)
      .on(RoomEvent.LocalTrackPublished, (pub) => {
        // Kamera baru dipublish → terapkan efek background yang dipilih (prosesor bertahan saat mute/ganti device)
        if (pub.source === Track.Source.Camera && backgroundMode.value !== 'off' && backgroundSupported()) {
          applyBackground(pub.track).catch((e) => onBackgroundError?.(e))
        }
        sync()
      })
      .on(RoomEvent.LocalTrackUnpublished, bump)
      .on(RoomEvent.TrackUnmuted, bump)
      .on(RoomEvent.ParticipantNameChanged, bump)
      .on(RoomEvent.ParticipantMetadataChanged, bump)
      .on(RoomEvent.ConnectionQualityChanged, bump)
      .on(RoomEvent.TrackSubscribed, (track) => {
        attachAudio(track)
        sync()
      })
      .on(RoomEvent.TrackUnsubscribed, (track) => {
        if (track.kind === Track.Kind.Audio) track.detach().forEach((el) => el.remove())
        sync()
      })
      .on(RoomEvent.TrackMuted, (pub, participant) => {
        // Mute oleh server (aksi host) — bukan dari tombol lokal kita.
        if (participant.isLocal && !selfToggling) {
          if (pub.source === Track.Source.Microphone) onLocalForcedMute?.()
          if (pub.source === Track.Source.ScreenShare) {
            room.localParticipant.setScreenShareEnabled(false).catch(() => {})
            onLocalForcedStopShare?.()
          }
        }
        sync()
      })
      .on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
        const now = Date.now()
        for (const s of speakers) lastSpoke.set(s.identity, now)
        sync()
      })
      .on(RoomEvent.AudioPlaybackStatusChanged, () => {
        canPlayAudio.value = room.canPlaybackAudio
      })
      .on(RoomEvent.DataReceived, (payload, participant, _kind, topic) => {
        if (participant) return // hanya paket dari server; kiriman peserta selalu punya pengirim
        try {
          onServerData?.(topic, JSON.parse(new TextDecoder().decode(payload)))
        } catch (e) {
          console.warn('server data:', e?.message)
        }
      })
      .on(RoomEvent.Reconnecting, () => (state.value = 'reconnecting'))
      .on(RoomEvent.Reconnected, () => {
        state.value = 'connected'
        sync()
        onReconnected?.()
      })
      .on(RoomEvent.Disconnected, (reason) => {
        disconnectReason.value = reason ?? DisconnectReason.UNKNOWN_REASON
        state.value = 'disconnected'
        sync()
      })
  }

  async function connect({ url, token, micOn: wantMic, camOn: wantCam, audioInputId, videoInputId, audioOutputId }) {
    room = markRaw(
      new Room({
        adaptiveStream: true, // video yang tidak terlihat/berukuran kecil diminta di layer rendah
        dynacast: true, // berhenti mengirim layer simulcast yang tidak ditonton siapa pun
        videoCaptureDefaults: {
          resolution: VideoPresets.h720.resolution,
          deviceId: videoInputId || undefined,
        },
        audioCaptureDefaults: {
          deviceId: audioInputId || undefined,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        audioOutput: audioOutputId ? { deviceId: audioOutputId } : undefined,
        publishDefaults: {
          videoCodec: 'vp8',
          simulcast: true, // 720p utama + 360p/180p untuk grid kecil
          videoEncoding: VideoPresets.h720.encoding,
          videoSimulcastLayers: [VideoPresets.h180, VideoPresets.h360],
          dtx: true,
          red: true,
        },
      }),
    )
    roomRef.value = room
    audioContainer = document.createElement('div')
    audioContainer.style.display = 'none'
    document.body.appendChild(audioContainer)

    bindEvents()
    state.value = 'connecting'
    await room.connect(url, token)
    state.value = 'connected'
    canPlayAudio.value = room.canPlaybackAudio
    sync()
    ready = true

    selfToggling = true
    const results = await Promise.allSettled([
      room.localParticipant.setMicrophoneEnabled(!!wantMic),
      room.localParticipant.setCameraEnabled(!!wantCam),
    ])
    selfToggling = false
    sync()
    return results.filter((r) => r.status === 'rejected').map((r) => r.reason)
  }

  async function withSelfToggle(fn) {
    selfToggling = true
    try {
      return await fn()
    } finally {
      selfToggling = false
      sync()
    }
  }

  const toggleMic = () => withSelfToggle(() => room.localParticipant.setMicrophoneEnabled(!micOn.value))
  const toggleCam = () => withSelfToggle(() => room.localParticipant.setCameraEnabled(!camOn.value))

  async function startScreenShare() {
    await withSelfToggle(() => room.localParticipant.setScreenShareEnabled(true, SCREEN_CAPTURE, SCREEN_PUBLISH))
    const track = room.localParticipant.getTrackPublication(Track.Source.ScreenShare)?.track
    if (track?.mediaStreamTrack && 'contentHint' in track.mediaStreamTrack) {
      track.mediaStreamTrack.contentHint = 'detail'
    }
  }
  const stopScreenShare = () => withSelfToggle(() => room.localParticipant.setScreenShareEnabled(false))

  /** Ganti efek background kamera; dipanggil dari pengaturan. */
  async function setBackground(mode) {
    const prev = backgroundMode.value
    backgroundMode.value = mode
    const track = room?.localParticipant.getTrackPublication(Track.Source.Camera)?.track
    if (!track) return
    try {
      await applyBackground(track, mode)
    } catch (e) {
      backgroundMode.value = prev
      throw e
    }
  }

  async function switchDevice(kind, deviceId) {
    await room.switchActiveDevice(kind, deviceId)
  }

  /** Perangkat & status mic/kamera saat ini, untuk dipakai lagi setelah pindah room. */
  function currentPrefs() {
    const prefs = { micOn: micOn.value, camOn: camOn.value }
    for (const [key, kind] of [['audioInputId', 'audioinput'], ['videoInputId', 'videoinput'], ['audioOutputId', 'audiooutput']]) {
      const id = room?.getActiveDevice(kind)
      if (id && id !== 'default') prefs[key] = id
    }
    return prefs
  }

  async function startAudio() {
    await room?.startAudio()
    canPlayAudio.value = room?.canPlaybackAudio ?? true
  }

  async function leave() {
    if (room) await room.disconnect()
    cleanup()
  }

  function cleanup() {
    audioContainer?.remove()
    audioContainer = null
  }

  return {
    room: roomRef,
    version,
    participants,
    screenShares,
    lastSpoke,
    state,
    disconnectReason,
    canPlayAudio,
    micOn,
    camOn,
    sharing,
    connect,
    toggleMic,
    toggleCam,
    startScreenShare,
    stopScreenShare,
    switchDevice,
    setBackground,
    currentPrefs,
    startAudio,
    leave,
  }
}
