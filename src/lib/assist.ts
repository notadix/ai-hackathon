import { coach, type CoachResult } from '../engine/coach'
import { reviewContext, suggestPrefs, planStats, type Finding, type PrefSuggestion } from '../engine/critique'
import { DOW_LONG } from '../engine/dates'
import { headline, topicWhy } from '../engine/explain'
import type { Allocation, Plan } from '../engine/types'
import type { Validation } from '../engine/validate'
import { api } from './api'
import { getAiConfig } from './suggest'

/** AI sits on top of the planning engine. Every function here has a built-in answer for when AI is off or fails. */
export type Source = 'ai' | 'builtin'

async function ask<T>(task: string, context: unknown): Promise<{ ok: true; data: T } | { ok: false; note: string }> {
  try {
    const r = await api.aiAssist<T>(task, context, getAiConfig())
    return { ok: true, data: r.result }
  } catch (err) {
    const status = (err as { status?: number }).status
    const quiet = status === 503 || status === 401 || status === undefined
    return { ok: false, note: quiet ? '' : (err as Error).message }
  }
}

const topicRefs = (plan: Plan) => plan.topics.slice(0, 60).map((t) => ({ id: t.id, name: t.name.slice(0, 80), mastery: t.mastery }))

// ---- explanations in plain words ----
export interface Explanation {
  source: Source
  summary: string
  topics: Record<string, string>
  note?: string
}

export async function explainPlan(plan: Plan, alloc: Allocation): Promise<Explanation> {
  const ranked = alloc.analyses.filter((a) => !a.deferred).slice(0, 10)
  const r = await ask<{ summary: string; topics: { name: string; text: string }[] }>('explain', {
    headline: headline(plan, alloc),
    topics: ranked.map((a) => ({
      name: a.topic.name.slice(0, 80),
      rank: a.rank,
      share: Math.round(a.share * 100),
      minutes: Math.round(a.learn + a.practice + a.revise),
      mastery: Math.round(a.effMastery * 10) / 10,
      importance: a.topic.importance,
      facts: topicWhy(a, alloc.analyses.length, alloc).slice(0, 4),
    })),
  })
  if (r.ok) return { source: 'ai', summary: r.data.summary, topics: Object.fromEntries(r.data.topics.map((t) => [t.name, t.text])) }
  const topics = Object.fromEntries(ranked.slice(0, 8).map((a) => [a.topic.name, topicWhy(a, alloc.analyses.length, alloc).slice(0, 2).join(' ')]))
  return { source: 'builtin', summary: headline(plan, alloc), topics, note: r.note || undefined }
}

// ---- coach ----
export type CoachAnswer = CoachResult & { source: Source }

const MASTERY_WORD = ['', 'brand new', 'shaky', 'getting there', 'solid', 'exam ready']

/** Rules answer first: they are instant, free and exact. AI handles what the rules do not understand. */
export async function askCoach(plan: Plan, input: string): Promise<CoachAnswer> {
  const rules = coach(plan, input)
  if (rules.ok || !input.trim()) return { ...rules, source: 'builtin' }
  const r = await ask<{ reply: string; mastery: { id: string; value: number }[]; weekly: { day: number; hours: number } | null; override: { date: string; hours: number } | null }>('coach', {
    message: input.slice(0, 500),
    today: plan.today,
    topics: topicRefs(plan),
  })
  if (!r.ok) return { ...rules, source: 'builtin', message: r.note ? `${rules.message} (${r.note})` : rules.message }
  const d = r.data
  const changes: string[] = []
  for (const m of d.mastery) {
    const t = plan.topics.find((x) => x.id === m.id)
    if (t && t.mastery !== m.value) changes.push(`${t.name} set to ${m.value} of 5 (${MASTERY_WORD[m.value]})`)
  }
  const mastery = d.mastery.filter((m) => plan.topics.find((x) => x.id === m.id)?.mastery !== m.value)
  if (d.weekly) changes.push(`every ${DOW_LONG[d.weekly.day]} is now ${d.weekly.hours} h`)
  if (d.override) changes.push(`${d.override.date} is now ${d.override.hours} h`)
  const message = [d.reply, changes.length ? `Updated: ${changes.join('; ')}.` : ''].filter(Boolean).join(' ')
  return { ok: true, message, source: 'ai', mastery: mastery.length ? mastery : undefined, weekly: d.weekly ?? undefined, override: d.override ?? undefined }
}

// ---- mastery from notes ----
export interface MasteryProposal {
  id: string
  name: string
  from: number
  to: number
  reason: string
}

export async function estimateMastery(plan: Plan, notes: string): Promise<{ source: Source; items: MasteryProposal[]; note?: string }> {
  const text = notes.trim().slice(0, 4000)
  const r = await ask<{ mastery: { id: string; value: number; reason?: string }[] }>('mastery', { notes: text, topics: topicRefs(plan) })
  const toItems = (list: { id: string; value: number; reason?: string }[]): MasteryProposal[] =>
    list.flatMap((m) => {
      const t = plan.topics.find((x) => x.id === m.id)
      return t && t.mastery !== m.value ? [{ id: t.id, name: t.name, from: t.mastery, to: m.value, reason: m.reason ?? '' }] : []
    })
  if (r.ok) return { source: 'ai', items: toItems(r.data.mastery) }
  // built in: read each sentence with the rule coach and keep the last opinion per topic
  const found = new Map<string, { id: string; value: number; reason: string }>()
  for (const sentence of text.split(/[\n.;!?]+/).map((s) => s.trim()).filter(Boolean)) {
    const c = coach(plan, sentence)
    for (const m of c.mastery ?? []) found.set(m.id, { ...m, reason: sentence.slice(0, 140) })
  }
  return { source: 'builtin', items: toItems([...found.values()]), note: r.note || undefined }
}

// ---- plan review ----
export async function aiSecondOpinion(plan: Plan, alloc: Allocation, v: Validation, findings: Finding[]): Promise<{ ok: true; items: Finding[] } | { ok: false; note: string }> {
  const r = await ask<{ items: Finding[] }>('critique', reviewContext(plan, alloc, v, findings))
  return r.ok ? { ok: true, items: r.data.items } : { ok: false, note: r.note || 'AI is not available, so only the built-in review is shown.' }
}

// ---- better settings after a hard week ----
export async function suggestSettings(plan: Plan, alloc: Allocation): Promise<PrefSuggestion & { source: Source }> {
  const rules = suggestPrefs(plan, alloc)
  const base = { maxSession: plan.prefs?.maxSession ?? 60, bufferPct: plan.prefs?.bufferPct ?? 8, mocks: plan.prefs?.mocks ?? true }
  const r = await ask<{ prefs: typeof base; reason: string }>('tweaks', { prefs: base, stats: planStats(plan, alloc) })
  if (!r.ok) return { ...rules, source: 'builtin' }
  const changed = r.data.prefs.maxSession !== base.maxSession || r.data.prefs.bufferPct !== base.bufferPct || r.data.prefs.mocks !== base.mocks
  return { prefs: r.data.prefs, reason: r.data.reason, changed, source: 'ai' }
}

// ---- fill in one topic ----
export interface Enrichment {
  source: Source
  importance: number | null
  prereqs: string[]
  tasks: string[]
  note?: string
}

export async function enrichTopic(plan: Plan, topicId: string): Promise<Enrichment | null> {
  const t = plan.topics.find((x) => x.id === topicId)
  if (!t) return null
  const r = await ask<{ importance: number | null; prereqs: string[]; tasks: string[] }>('enrich', {
    topic: { name: t.name.slice(0, 80) },
    goal: plan.goal?.target ? `${plan.name}: ${plan.goal.target}` : plan.name,
    others: plan.topics.filter((x) => x.id !== t.id).slice(0, 60).map((x) => ({ id: x.id, name: x.name.slice(0, 80) })),
  })
  if (r.ok) return { source: 'ai', ...r.data }
  return {
    source: 'builtin',
    importance: null,
    prereqs: [],
    tasks: [`Solve five practice questions on ${t.name}`, `Explain ${t.name} aloud for five minutes without notes, then check the gaps`, `Write a one page summary of ${t.name} from memory`],
    note: r.note || 'AI is not available, so general practice tasks were added.',
  }
}
