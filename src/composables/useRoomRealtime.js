import { ref, computed } from 'vue'
import { supabase } from '../lib/supabase'

export const REACTION_EMOJIS = ['👍', '👏', '😂', '❤️', '🎉']

/**
 * Interaksi non-media via Supabase Realtime (PRD §4.4):
 *  - broadcast "chat"      : pesan teks (juga disimpan via RPC post_room_message)
 *  - broadcast "reaction"  : floating emoji
 *  - broadcast "control"   : permintaan stop share (take over), host menurunkan tangan
 *  - presence              : status raise hand (bertahan untuk peserta yang baru masuk)
 *  - breakout room memakai channel sendiri (`channelName`) dan chat-nya tidak disimpan (`persist: false`)
 *  - event tambahan        : didaftarkan lewat on(event, fn) sebelum join() (mis. "collab")
 */
export function useRoomRealtime({ code, channelName = code, persist = true, identity, name, onControl, onIncomingMessage }) {
  const messages = ref([])
  const unread = ref(0)
  const chatOpen = ref(false)
  const reactions = ref([])
  const presence = ref({}) // identity -> { name, hand }
  const myHand = ref(null)
  let channel = null
  let left = false
  const extraHandlers = new Map() // event -> [fn]
  const subscribedHooks = []

  /** Daftarkan handler broadcast tambahan; harus dipanggil sebelum join(). */
  function on(event, fn) {
    if (!extraHandlers.has(event)) extraHandlers.set(event, [])
    extraHandlers.get(event).push(fn)
  }
  /** Dipanggil setiap kali channel tersambung (termasuk setelah reconnect). */
  const onSubscribed = (fn) => subscribedHooks.push(fn)
  function broadcast(event, payload) {
    return channel?.send({ type: 'broadcast', event, payload })
  }

  const handQueue = computed(() =>
    Object.entries(presence.value)
      .filter(([, s]) => s.hand)
      .map(([id, s]) => ({ identity: id, name: s.name, at: s.hand }))
      .sort((a, b) => a.at - b.at),
  )
  const handOrder = computed(() => new Map(handQueue.value.map((h, i) => [h.identity, i + 1])))

  function addMessage(msg) {
    if (messages.value.some((m) => m.id === msg.id)) return
    messages.value.push(msg)
    if (messages.value.length > 500) messages.value.splice(0, messages.value.length - 500)
    if (!chatOpen.value && msg.identity !== identity) unread.value++
  }

  function spawnReaction({ emoji, name: from }) {
    if (!REACTION_EMOJIS.includes(emoji)) return
    if (reactions.value.length > 40) return
    const id = crypto.randomUUID()
    reactions.value.push({ id, emoji, name: from, left: 4 + Math.random() * 28, drift: Math.random() * 40 - 20 })
    setTimeout(() => {
      reactions.value = reactions.value.filter((r) => r.id !== id)
    }, 4200)
  }

  async function loadHistory() {
    const { data, error } = await supabase.rpc('get_room_messages', { p_code: code })
    if (error || !data) return
    messages.value = data.map((m) => ({
      id: m.id,
      identity: null,
      name: m.sender_name,
      text: m.content,
      at: new Date(m.created_at).getTime(),
    }))
  }

  const trackPresence = () => channel?.track({ name, hand: myHand.value })

  async function join() {
    if (!supabase) return
    if (persist) await loadHistory()
    if (left) return // sudah pindah/keluar selagi riwayat dimuat
    channel = supabase.channel(`kongkow:${channelName}`, {
      config: { broadcast: { self: false }, presence: { key: identity } },
    })
    channel
      .on('broadcast', { event: 'chat' }, ({ payload }) => {
        const isNew = !messages.value.some((m) => m.id === payload.id)
        addMessage(payload)
        if (isNew && payload.identity !== identity) onIncomingMessage?.(payload)
      })
      .on('broadcast', { event: 'reaction' }, ({ payload }) => spawnReaction(payload))
      .on('broadcast', { event: 'control' }, ({ payload }) => {
        if (payload.target !== identity && payload.target !== '*') return
        if (payload.type === 'lower-hand') setHand(false)
        onControl?.(payload)
      })
    for (const [event, fns] of extraHandlers) {
      channel.on('broadcast', { event }, ({ payload }) => fns.forEach((fn) => fn(payload)))
    }
    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState()
        const next = {}
        for (const [key, metas] of Object.entries(state)) {
          const latest = metas[metas.length - 1]
          next[key] = { name: latest?.name, hand: latest?.hand || null }
        }
        presence.value = next
      })
      .subscribe((status) => {
        if (status !== 'SUBSCRIBED') return
        trackPresence()
        subscribedHooks.forEach((fn) => fn())
      })
  }

  function sendMessage(text) {
    const clean = text.trim().slice(0, 2000)
    if (!clean) return
    const msg = { id: crypto.randomUUID(), identity, name, text: clean, at: Date.now() }
    addMessage(msg)
    channel?.send({ type: 'broadcast', event: 'chat', payload: msg })
    if (!persist) return
    supabase?.rpc('post_room_message', { p_code: code, p_sender: name, p_content: clean }).then(({ error }) => {
      if (error) console.warn('Failed to save chat message:', error.message)
    })
  }

  function sendReaction(emoji) {
    const payload = { emoji, name }
    spawnReaction(payload)
    channel?.send({ type: 'broadcast', event: 'reaction', payload })
  }

  function sendControl(payload) {
    channel?.send({ type: 'broadcast', event: 'control', payload: { ...payload, from: identity, fromName: name } })
  }

  function setHand(raised) {
    myHand.value = raised ? Date.now() : null
    trackPresence()
  }

  function setChatOpen(open) {
    chatOpen.value = open
    if (open) unread.value = 0
  }

  async function leave() {
    left = true
    if (channel) {
      await channel.untrack().catch(() => {})
      await supabase.removeChannel(channel)
      channel = null
    }
  }

  return {
    messages,
    unread,
    chatOpen,
    reactions,
    myHand,
    handQueue,
    handOrder,
    join,
    leave,
    sendMessage,
    sendReaction,
    sendControl,
    on,
    onSubscribed,
    broadcast,
    setHand,
    setChatOpen,
  }
}
