import { inviteLink } from './rooms'

/** Rapat terjadwal tidak punya durasi; pakai 1 jam sebagai default di kalender. */
const DEFAULT_MINUTES = 60

const stamp = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')

function eventOf(room) {
  const start = new Date(room.scheduled_at)
  const end = new Date(start.getTime() + DEFAULT_MINUTES * 60_000)
  const link = inviteLink(room.room_code)
  const details = [room.description, `Join: ${link}`].filter(Boolean).join('\n\n')
  return { start, end, link, details, title: room.title }
}

export function googleCalendarUrl(room) {
  const e = eventOf(room)
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: e.title,
    dates: `${stamp(e.start)}/${stamp(e.end)}`,
    details: e.details,
    location: e.link,
  })
  return `https://calendar.google.com/calendar/render?${params}`
}

const icsText = (s) => String(s).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, (m) => `\\${m}`)
// RFC 5545: baris maksimal 75 oktet, lanjutan diawali spasi
const fold = (line) => line.match(/.{1,73}/g).join('\r\n ')

export function downloadIcs(room) {
  const e = eventOf(room)
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//KongKow//Meeting//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${room.room_code}@kongkow`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(e.start)}`,
    `DTEND:${stamp(e.end)}`,
    `SUMMARY:${icsText(e.title)}`,
    `DESCRIPTION:${icsText(e.details)}`,
    `LOCATION:${icsText(e.link)}`,
    `URL:${e.link}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT10M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${icsText(e.title)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  const blob = new Blob([lines.map(fold).join('\r\n') + '\r\n'], { type: 'text/calendar;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `${room.title.replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-') || 'kongkow'}.ics`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
