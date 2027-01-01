import { reactive, ref, computed } from 'vue'

/**
 * Aktivitas bersama di dalam call — polls, Q&A, pesan yang di-pin, whiteboard —
 * lewat broadcast Supabase Realtime (event "collab") di channel room yang sama.
 *
 * Tidak disimpan di database: state hidup selama call berlangsung. Peserta yang baru masuk
 * mengirim "sync-req" dan salah satu peserta lain (dipilih acak, sisanya membatalkan) membalas
 * dengan "sync-state" berisi snapshot. Aksi khusus host diverifikasi penerima lewat metadata
 * LiveKit (role host), bukan dipercaya dari payload.
 */
const HOST_ONLY = new Set(['poll-create', 'poll-close', 'poll-delete', 'q-answer', 'pin', 'wb-clear'])
const MAX_STROKES = 600
export const MAX_POLL_OPTIONS = 6
const uid = () => crypto.randomUUID()

export function useCollab({ rt, identity, name, isHostIdentity, onEvent }) {
  const polls = reactive({}) // id -> { id, question, options[], by, at, closed, votes: { identity: index } }
  const questions = reactive({}) // id -> { id, text, name, identity, at, answered, upvotes: { identity: true } }
  const pin = ref(null) // { message: { name, text, at } | null, at, by }
  // Whiteboard: Map non-reaktif (bisa ribuan titik) + counter versi untuk memicu redraw
  const strokes = new Map() // id -> { id, identity, color, size, pts: [x,y,...] (0..10000), at }
  const wbVersion = ref(0)
  let wbClearedAt = 0

  const send = (type, data = {}) => rt.broadcast('collab', { type, from: identity, fromName: name, ...data })

  function apply(msg, local = false) {
    if (!msg || typeof msg.type !== 'string') return
    if (!local && HOST_ONLY.has(msg.type) && !isHostIdentity(msg.from)) return
    switch (msg.type) {
      case 'poll-create': {
        const p = msg.poll
        if (!p?.id || polls[p.id] || !Array.isArray(p.options)) return
        polls[p.id] = { ...p, byId: msg.from, options: p.options.slice(0, MAX_POLL_OPTIONS), votes: { ...(p.votes || {}) }, closed: !!p.closed }
        if (!local) onEvent?.('poll', polls[p.id])
        return
      }
      case 'poll-vote': {
        const p = polls[msg.pollId]
        if (p && !p.closed && Number.isInteger(msg.option) && msg.option >= 0 && msg.option < p.options.length) p.votes[msg.from] = msg.option
        return
      }
      case 'poll-close':
        if (polls[msg.pollId]) polls[msg.pollId].closed = true
        return
      case 'poll-delete':
        delete polls[msg.pollId]
        return
      case 'q-ask': {
        const q = msg.q
        if (!q?.id || questions[q.id] || !q.text) return
        questions[q.id] = { ...q, identity: local ? identity : msg.from, upvotes: { ...(q.upvotes || {}) }, answered: !!q.answered }
        if (!local) onEvent?.('question', questions[q.id])
        return
      }
      case 'q-upvote': {
        const q = questions[msg.qid]
        if (!q) return
        if (msg.on) q.upvotes[msg.from] = true
        else delete q.upvotes[msg.from]
        return
      }
      case 'q-answer':
        if (questions[msg.qid]) questions[msg.qid].answered = !!msg.answered
        return
      case 'q-delete': {
        const q = questions[msg.qid]
        // Host boleh menghapus apa saja; penanya boleh menghapus pertanyaannya sendiri
        if (q && (local || isHostIdentity(msg.from) || q.identity === msg.from)) delete questions[msg.qid]
        return
      }
      case 'pin':
        if (!pin.value || (msg.at || 0) >= (pin.value.at || 0)) pin.value = { message: msg.message || null, at: msg.at || Date.now(), by: msg.fromName, byId: msg.from }
        return
      case 'wb-stroke': {
        const s = msg.stroke
        if (!s?.id || !Array.isArray(s.pts) || (s.at || 0) < wbClearedAt) return
        const cur = strokes.get(s.id)
        if (cur && cur.pts.length > s.pts.length) return
        strokes.set(s.id, { ...s, identity: local ? identity : msg.from })
        if (strokes.size > MAX_STROKES) strokes.delete(strokes.keys().next().value)
        wbVersion.value++
        if (!local) onEvent?.('stroke', s)
        return
      }
      case 'wb-undo': {
        const s = strokes.get(msg.strokeId)
        if (s && (local || s.identity === msg.from)) {
          strokes.delete(msg.strokeId)
          wbVersion.value++
        }
        return
      }
      case 'wb-clear':
        wbClearedAt = Math.max(wbClearedAt, msg.at || Date.now())
        strokes.clear()
        wbVersion.value++
        return
      case 'sync-req':
        return answerSync(msg.reqId)
      case 'sync-state':
        if (msg.reqId === pendingReq) cancelSync()
        return merge(msg.state)
    }
  }

  function act(type, data) {
    if (HOST_ONLY.has(type) && !isHostIdentity(identity)) return
    const msg = { type, from: identity, fromName: name, ...data }
    apply(msg, true)
    send(type, data)
  }

  // ---- Sinkronisasi untuk peserta yang baru masuk ----
  let syncTimer = null
  let pendingReq = null
  const hasState = () => Object.keys(polls).length || Object.keys(questions).length || pin.value?.message || strokes.size

  function answerSync(reqId) {
    if (!reqId || !hasState()) return
    cancelSync()
    pendingReq = reqId
    // Jeda acak supaya hanya satu peserta yang menjawab; sisanya batal saat melihat jawaban itu
    syncTimer = setTimeout(() => {
      send('sync-state', { reqId, state: snapshot() })
      pendingReq = null
    }, 200 + Math.random() * 1200)
  }
  function cancelSync() {
    clearTimeout(syncTimer)
    syncTimer = null
    pendingReq = null
  }

  function snapshot() {
    return {
      polls: Object.values(polls),
      questions: Object.values(questions),
      pin: pin.value,
      strokes: [...strokes.values()],
      wbClearedAt,
    }
  }

  function merge(snap, trusted = false) {
    if (!snap || typeof snap !== 'object') return
    for (const p of snap.polls || []) {
      if (!p?.id || !Array.isArray(p.options) || !(trusted || isHostIdentity(p.byId))) continue
      if (!polls[p.id]) polls[p.id] = { ...p, votes: { ...(p.votes || {}) } }
      else {
        polls[p.id].votes = { ...(p.votes || {}), ...polls[p.id].votes }
        polls[p.id].closed ||= !!p.closed
      }
    }
    for (const q of snap.questions || []) {
      if (!q?.id) continue
      if (!questions[q.id]) questions[q.id] = { ...q, upvotes: { ...(q.upvotes || {}) } }
      else {
        questions[q.id].upvotes = { ...(q.upvotes || {}), ...questions[q.id].upvotes }
        questions[q.id].answered ||= !!q.answered
      }
    }
    if (snap.pin && (trusted || isHostIdentity(snap.pin.byId)) && (snap.pin.at || 0) > (pin.value?.at || 0)) pin.value = snap.pin
    if ((snap.wbClearedAt || 0) > wbClearedAt) {
      wbClearedAt = snap.wbClearedAt
      for (const [id, s] of strokes) if ((s.at || 0) < wbClearedAt) strokes.delete(id)
    }
    let changed = false
    for (const s of snap.strokes || []) {
      if (!s?.id || !Array.isArray(s.pts) || (s.at || 0) < wbClearedAt) continue
      const cur = strokes.get(s.id)
      if (!cur || cur.pts.length < s.pts.length) {
        strokes.set(s.id, s)
        changed = true
      }
    }
    if (changed) wbVersion.value++
  }

  /** Pulihkan state kita sendiri (kembali dari breakout room) — tepercaya, tanpa cek host yang mungkin belum kembali. */
  function restore(snap) {
    if (snap) merge(snap, true)
  }

  rt.on('collab', (msg) => apply(msg))
  rt.onSubscribed(() => send('sync-req', { reqId: uid() }))

  // ---- Aksi: polls ----
  function createPoll(question, options) {
    const clean = options.map((o) => o.trim().slice(0, 100)).filter(Boolean).slice(0, MAX_POLL_OPTIONS)
    if (!question.trim() || clean.length < 2) return
    act('poll-create', { poll: { id: uid(), question: question.trim().slice(0, 200), options: clean, by: name, at: Date.now(), votes: {} } })
  }
  const vote = (pollId, option) => act('poll-vote', { pollId, option })
  const closePoll = (pollId) => act('poll-close', { pollId })
  const deletePoll = (pollId) => act('poll-delete', { pollId })

  // ---- Aksi: Q&A ----
  function ask(text) {
    const clean = text.trim().slice(0, 300)
    if (clean) act('q-ask', { q: { id: uid(), text: clean, name, at: Date.now(), upvotes: {} } })
  }
  const toggleUpvote = (qid) => act('q-upvote', { qid, on: !questions[qid]?.upvotes[identity] })
  const setAnswered = (qid, answered) => act('q-answer', { qid, answered })
  const deleteQuestion = (qid) => act('q-delete', { qid })

  // ---- Aksi: pin pesan chat (salinan isi pesan; id pesan berbeda antara riwayat & broadcast) ----
  const pinMessage = (m) => act('pin', { message: { name: m.name, text: m.text, at: m.at }, at: Date.now() })
  const unpin = () => act('pin', { message: null, at: Date.now() })

  // ---- Aksi: whiteboard ----
  /** Kirim goresan yang sedang digambar (live) atau yang sudah selesai (final). */
  function drawStroke(stroke, final) {
    const s = { ...stroke, pts: stroke.pts.slice() }
    if (final) apply({ type: 'wb-stroke', from: identity, stroke: s }, true)
    send('wb-stroke', { stroke: s })
  }
  function undoStroke() {
    const mine = [...strokes.values()].filter((s) => s.identity === identity)
    const last = mine[mine.length - 1]
    if (last) act('wb-undo', { strokeId: last.id })
  }
  const clearBoard = () => act('wb-clear', { at: Date.now() })
  const strokeList = () => [...strokes.values()]

  const pollList = computed(() => Object.values(polls).sort((a, b) => b.at - a.at))
  const questionList = computed(() =>
    Object.values(questions).sort(
      (a, b) => a.answered - b.answered || Object.keys(b.upvotes).length - Object.keys(a.upvotes).length || a.at - b.at,
    ),
  )

  return {
    polls,
    pollList,
    questionList,
    pin,
    wbVersion,
    strokeList,
    createPoll,
    vote,
    closePoll,
    deletePoll,
    ask,
    toggleUpvote,
    setAnswered,
    deleteQuestion,
    pinMessage,
    unpin,
    drawStroke,
    undoStroke,
    clearBoard,
    snapshot,
    restore,
    dispose: cancelSync,
  }
}
