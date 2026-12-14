import { DOW_LONG, addDays, dow } from './dates'
import type { Plan } from './types'

export interface CoachResult {
  ok: boolean
  message: string
  /** mutations to apply */
  mastery?: { id: string; value: number }[]
  weekly?: { day: number; hours: number }
  override?: { date: string; hours: number }
}

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
const STOP = new Set(['the', 'a', 'an', 'and', 'of', 'in', 'on', 'at', 'with', 'i', 'im', "i'm", 'am', 'is', 'to', 'my', 'for', 'about', 'really', 'very', 'so', 'bit', 'quite', 'still'])

const tokens = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w && !STOP.has(w))

function matchTopic(plan: Plan, text: string) {
  const words = tokens(text)
  let best: { id: string; name: string; score: number } | null = null
  for (const t of plan.topics) {
    const tt = tokens(t.name + ' ' + t.id)
    let score = 0
    for (const w of words) {
      if (tt.some((x) => x === w || (w.length > 3 && (x.startsWith(w.slice(0, 4)) || w.startsWith(x.slice(0, 4)))))) score++
    }
    if (score > (best?.score ?? 0)) best = { id: t.id, name: t.name, score }
  }
  return best
}

/** A small rules based coach. It turns a sentence into structured plan updates. */
export function coach(plan: Plan, input: string): CoachResult {
  const text = input.trim().toLowerCase()
  if (!text) return { ok: false, message: 'Tell me what changed, for example: "I am weak at recursion" or "only 1 hour on Sunday".' }

  const hours = text.match(/(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)\b/)
  const none = /\b(no|zero|skip|off)\b.*\b(mon|tue|wed|thu|fri|sat|sun)/.test(text)
  const dayMatch = text.match(/\b(mon|tue|wed|thu|fri|sat|sun)[a-z]*/)
  if ((hours || none) && dayMatch) {
    const day = DAYS.indexOf(dayMatch[1])
    const h = none && !hours ? 0 : parseFloat(hours![1])
    if (/\b(every|each|usually|always|weekly)\b/.test(text)) {
      return { ok: true, message: `Every ${DOW_LONG[day]} is now ${h} hour${h === 1 ? '' : 's'}.`, weekly: { day, hours: h } }
    }
    let d = plan.today
    for (let i = 0; i < 8; i++) {
      if (dow(d) === day && d >= plan.today) break
      d = addDays(d, 1)
    }
    return { ok: true, message: `Next ${DOW_LONG[day]} (${d}) is now ${h} hour${h === 1 ? '' : 's'}.`, override: { date: d, hours: h } }
  }

  const weak = /(weak|struggl|stuck|bad at|hard|difficult|confus|don'?t (get|understand)|worried|scared)/.test(text)
  const strong = /(confident|strong|good at|nailed|easy|comfortable|understand|got it|mastered|fine with)/.test(text)
  if (weak || strong) {
    const m = matchTopic(plan, text)
    if (!m) return { ok: false, message: 'I could not tell which topic you mean. Try using the topic name.' }
    const t = plan.topics.find((x) => x.id === m.id)!
    const next = Math.min(5, Math.max(1, t.mastery + (weak && !strong ? -1 : 1)))
    if (next === t.mastery) return { ok: false, message: `${t.name} is already at ${t.mastery} of 5.` }
    return {
      ok: true,
      message: `Moved ${t.name} from ${t.mastery} to ${next} of 5. ${next < t.mastery ? 'It will get more time.' : 'It will get less time.'}`,
      mastery: [{ id: m.id, value: next }],
    }
  }

  return { ok: false, message: 'I can change mastery ("weak at recursion") or hours ("only 1 hour on Sunday", "no study on Friday").' }
}
