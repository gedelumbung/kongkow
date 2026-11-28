const URL_RE = /\b((?:https?:\/\/|www\.)[^\s<>"']+[^\s<>"'.,;:!?)\]}])/gi

/** Pecah teks menjadi segmen {type:'text'|'link'} — dirender tanpa v-html (aman dari XSS). */
export function linkify(text) {
  const parts = []
  let last = 0
  for (const m of text.matchAll(URL_RE)) {
    if (m.index > last) parts.push({ type: 'text', value: text.slice(last, m.index) })
    const raw = m[0]
    const href = raw.startsWith('http') ? raw : `https://${raw}`
    parts.push({ type: 'link', value: raw, href })
    last = m.index + raw.length
  }
  if (last < text.length) parts.push({ type: 'text', value: text.slice(last) })
  return parts
}
