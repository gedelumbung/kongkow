/**
 * Menentukan urutan tile grid dengan halaman pertama yang stabil.
 * - Jika semua peserta muat di satu halaman: urutan join dipertahankan.
 * - Jika lebih: pembicara aktif yang berada di luar halaman 1 dipromosikan ke halaman 1,
 *   menggantikan slot peserta yang paling lama tidak berbicara (PRD §4.2 Active Speaker).
 */
export function createSpeakerPager() {
  let firstPage = []

  return function order(list, pageSize, lastSpoke, pinnedIds = new Set()) {
    if (list.length <= pageSize) {
      firstPage = list.map((p) => p.identity)
      return list
    }
    const byId = new Map(list.map((p) => [p.identity, p]))
    let fp = firstPage.filter((id) => byId.has(id)).slice(0, pageSize)
    for (const p of list) {
      if (fp.length >= pageSize) break
      if (!fp.includes(p.identity)) fp.push(p.identity)
    }

    const now = Date.now()
    const recent = list
      .filter((p) => !fp.includes(p.identity) && now - (lastSpoke.get(p.identity) || 0) < 4000)
      .sort((a, b) => lastSpoke.get(b.identity) - lastSpoke.get(a.identity))

    for (const p of recent) {
      let victim = -1
      let oldest = Infinity
      fp.forEach((id, i) => {
        if (byId.get(id)?.isLocal || pinnedIds.has(id)) return
        const t = lastSpoke.get(id) || 0
        if (t < oldest) {
          oldest = t
          victim = i
        }
      })
      if (victim >= 0 && oldest < lastSpoke.get(p.identity)) fp[victim] = p.identity
    }

    firstPage = fp
    const fpSet = new Set(fp)
    return [...fp.map((id) => byId.get(id)), ...list.filter((p) => !fpSet.has(p.identity))]
  }
}

/** Hitung ukuran tile 16:9 terbesar yang muat untuk n tile di area w×h. */
export function bestGrid(n, w, h, gap = 8, aspect = 16 / 9) {
  if (!n || !w || !h) return { cols: 1, tileW: 0, tileH: 0 }
  let best = { cols: 1, tileW: 0, tileH: 0 }
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols)
    const maxW = (w - gap * (cols - 1)) / cols
    const maxH = (h - gap * (rows - 1)) / rows
    const tileW = Math.min(maxW, maxH * aspect)
    if (tileW > best.tileW) best = { cols, tileW: Math.floor(tileW), tileH: Math.floor(tileW / aspect) }
  }
  return best
}
