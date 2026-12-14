import { addDays, dow } from '../engine/dates'
import { sessionsOn } from '../engine/scheduler'
import type { Plan } from '../engine/types'
import { labelOf } from './kinds'

function download(name: string, mime: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'plan'

export function exportJSON(plan: Plan) {
  download(`${slug(plan.name)}.json`, 'application/json', JSON.stringify(plan, null, 2))
}

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n')
const d8 = (s: string) => s.replace(/-/g, '')
const hm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}${String(min % 60).padStart(2, '0')}00`

export function exportICS(plan: Plan) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Cadence//Study plan//EN', 'CALSCALE:GREGORIAN']
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z'
  const dates = [...new Set(plan.sessions.map((s) => s.date))].sort()
  for (const d of dates) {
    let t = dow(d) >= 5 ? 10 * 60 : 18 * 60
    for (const s of sessionsOn(plan, d)) {
      const topic = plan.topics.find((x) => x.id === s.topicId)?.name
      lines.push(
        'BEGIN:VEVENT',
        `UID:${s.id}@cadence`,
        `DTSTAMP:${stamp}`,
        `DTSTART:${d8(d)}T${hm(t)}`,
        `DTEND:${d8(d)}T${hm(t + s.minutes)}`,
        `SUMMARY:${esc(`${labelOf(plan, s.kind)}: ${topic ?? 'Timed mock test'}`)}`,
        'END:VEVENT',
      )
      t += s.minutes
    }
  }
  for (const e of plan.events ?? []) {
    lines.push('BEGIN:VEVENT', `UID:${e.id}@cadence`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${d8(e.date)}`, `DTEND;VALUE=DATE:${d8(addDays(e.date, Math.max(1, e.days)))}`, `SUMMARY:${esc(e.title)}`, ...(e.note ? [`DESCRIPTION:${esc(e.note)}`] : []), 'END:VEVENT')
  }
  lines.push('BEGIN:VEVENT', `UID:exam-${plan.id}@cadence`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${d8(plan.examDate)}`, `DTEND;VALUE=DATE:${d8(addDays(plan.examDate, 1))}`, `SUMMARY:${esc(`Exam: ${plan.name}`)}`, 'END:VEVENT', 'END:VCALENDAR')
  download(`${slug(plan.name)}.ics`, 'text/calendar', lines.join('\r\n'))
}

