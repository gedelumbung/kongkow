import { ref, watch, onBeforeUnmount } from 'vue'

/** Level suara (0..1) dari MediaStreamTrack audio — untuk indikator di Pre-Join. */
export function useMicLevel(trackRef) {
  const level = ref(0)
  let ctx = null
  let raf = 0

  function stop() {
    cancelAnimationFrame(raf)
    ctx?.close().catch(() => {})
    ctx = null
    level.value = 0
  }

  function start(mst) {
    stop()
    if (!mst) return
    const AC = window.AudioContext || window.webkitAudioContext
    ctx = new AC()
    const src = ctx.createMediaStreamSource(new MediaStream([mst]))
    const analyser = ctx.createAnalyser()
    analyser.fftSize = 512
    src.connect(analyser)
    const buf = new Uint8Array(analyser.fftSize)
    const loop = () => {
      analyser.getByteTimeDomainData(buf)
      let sum = 0
      for (const v of buf) {
        const x = (v - 128) / 128
        sum += x * x
      }
      const rms = Math.sqrt(sum / buf.length)
      level.value = Math.min(1, level.value * 0.6 + Math.min(1, rms * 4) * 0.4)
      raf = requestAnimationFrame(loop)
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})
    loop()
  }

  watch(trackRef, (t) => start(t), { immediate: true })
  onBeforeUnmount(stop)
  return level
}
