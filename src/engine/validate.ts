import { addDays, fmtDay, fmtMin, range, weekStart } from './dates'
import { capacityMin } from './scheduler'
import type { Plan } from './types'

export interface DayCheck {
  date: string
  scheduled: number
  capacity: number
  ok: boolean
  /** minutes already studied beyond today's stated hours, which are history rather than a plan to check */
  excessDone: number
}

export interface Check {
  id: string
  label: string
  pass: boolean
  detail: string
}

export interface Validation {
  ok: boolean
  days: DayCheck[]
  weeks: { start: string; scheduled: number; capacity: number; ok: boolean }[]
  checks: Check[]
  totalScheduled: number
  totalCapacity: number
}

/** Proves the schedule never asks for more time than the student stated. */
export function validatePlan(plan: Plan): Validation {
  const end = addDays(plan.examDate, -1)
  const days: DayCheck[] = range(plan.start, end).map((date) => {
    const onDay = plan.sessions.filter((s) => s.date === date)
    const scheduled = onDay.reduce((a, s) => a + s.minutes, 0)
    const capacity = capacityMin(plan, date)
    // time already studied is history: if hours were lowered afterwards, only the planned part is held to the limit
    const done = onDay.filter((s) => s.done).reduce((a, s) => a + s.minutes, 0)
    const excessDone = Math.max(0, done - capacity)
    return { date, scheduled, capacity, ok: scheduled <= Math.max(capacity, done), excessDone }
  })

  const weekMap = new Map<string, { scheduled: number; capacity: number; excessDone: number }>()
  for (const d of days) {
    const w = weekStart(d.date)
    const cur = weekMap.get(w) ?? { scheduled: 0, capacity: 0, excessDone: 0 }
    cur.scheduled += d.scheduled
    cur.capacity += d.capacity
    cur.excessDone += d.excessDone
    weekMap.set(w, cur)
  }
  const weeks = [...weekMap.entries()].map(([start, { excessDone, ...v }]) => ({ start, ...v, ok: v.scheduled <= v.capacity + excessDone }))

  const over = days.filter((d) => !d.ok)
  const outside = plan.sessions.filter((s) => s.date < plan.start || s.date > end)
  const badMinutes = plan.sessions.filter((s) => s.minutes <= 0 || s.minutes % 15 !== 0)
  const totalScheduled = days.reduce((a, d) => a + d.scheduled, 0)
  const totalCapacity = days.reduce((a, d) => a + d.capacity, 0)
  const totalExcessDone = days.reduce((a, d) => a + d.excessDone, 0)
  const overWeeks = weeks.filter((w) => !w.ok)

  const checks: Check[] = [
    {
      id: 'daily',
      label: 'Every day within stated hours',
      pass: over.length === 0,
      detail:
        over.length === 0
          ? `${days.length} days checked, none over its limit`
          : `${over.length} day(s) over: ${over.slice(0, 3).map((d) => `${fmtDay(d.date)} ${fmtMin(d.scheduled)} of ${fmtMin(d.capacity)}`).join(', ')}`,
    },
    {
      id: 'weekly',
      label: 'Every week within stated hours',
      pass: overWeeks.length === 0,
      detail:
        overWeeks.length === 0
          ? `${weeks.length} weeks checked, none over`
          : `${overWeeks.length} week(s) over their weekly total`,
    },
    {
      id: 'window',
      label: 'Nothing before the start or on exam day',
      pass: outside.length === 0,
      detail: outside.length === 0 ? 'All sessions sit inside the study window' : `${outside.length} session(s) outside the window`,
    },
    {
      id: 'minutes',
      label: 'Session lengths are valid',
      pass: badMinutes.length === 0,
      detail: badMinutes.length === 0 ? 'All sessions are positive multiples of 15 minutes' : `${badMinutes.length} invalid session length(s)`,
    },
    {
      id: 'total',
      label: 'Total scheduled does not exceed total available',
      pass: totalScheduled <= totalCapacity + totalExcessDone,
      detail: `${fmtMin(totalScheduled)} scheduled of ${fmtMin(totalCapacity)} available`,
    },
  ]

  return { ok: checks.every((c) => c.pass), days, weeks, checks, totalScheduled, totalCapacity }
}
