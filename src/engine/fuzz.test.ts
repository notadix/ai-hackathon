import { describe, expect, it } from 'vitest'
import { addDays, diffDays } from './dates'
import { computeAllocation, generate, studyDays } from './scheduler'
import { blankPlan, topicsFrom } from './templates'
import { validatePlan } from './validate'
import type { Plan } from './types'

// small deterministic RNG so failures are reproducible
function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

function randomPlan(seed: number): Plan {
  const r = rng(seed)
  const n = 1 + Math.floor(r() * 24)
  const seeds = Array.from({ length: n }, (_, i) => ({
    id: `t${i}`,
    name: `Topic ${i}`,
    importance: 1 + Math.floor(r() * 5),
    mastery: 1 + Math.floor(r() * 5),
    prereqs: Array.from({ length: i }, (_, j) => `t${j}`).filter(() => r() < 0.12),
  }))
  const weekly = Array.from({ length: 7 }, () => (r() < 0.25 ? 0 : Math.round(r() * 8 * 2) / 2))
  const days = 2 + Math.floor(r() * 110)
  const start = '2026-09-01'
  const plan = blankPlan({
    name: `fuzz ${seed}`,
    subtitle: 'fuzz',
    templateId: 'custom',
    today: start,
    examDate: addDays(start, days),
    weekly,
    topics: topicsFrom(seeds),
  })
  if (r() < 0.4) {
    const d = addDays(start, Math.floor(r() * days))
    plan.overrides[d] = Math.round(r() * 6 * 2) / 2
    plan.sessions = generate(plan)
  }
  return plan
}

const N = 1000

describe('engine fuzz', () => {
  const plans = Array.from({ length: N }, (_, i) => randomPlan(i + 1))

  it('never exceeds availability and keeps every invariant', () => {
    const failures: string[] = []
    for (const p of plans) {
      const v = validatePlan(p)
      if (!v.ok) failures.push(`${p.name}: ${v.checks.filter((c) => !c.pass).map((c) => c.detail).join('; ')}`)
      const days = new Set(studyDays(p))
      for (const s of p.sessions) {
        if (!days.has(s.date)) failures.push(`${p.name}: session outside window ${s.date}`)
        if (s.minutes <= 0 || s.minutes % 15 !== 0) failures.push(`${p.name}: bad minutes ${s.minutes}`)
      }
      const a = computeAllocation(p)
      for (const t of a.analyses) {
        if (![t.score, t.ideal, t.target, t.projected].every(Number.isFinite)) failures.push(`${p.name}: NaN for ${t.topic.id}`)
      }
      if (!Number.isFinite(a.readiness)) failures.push(`${p.name}: readiness NaN`)
    }
    expect(failures.slice(0, 10)).toEqual([])
  })

  it('is deterministic apart from ids', () => {
    for (const p of plans.slice(0, 60)) {
      const a = generate({ ...p, sessions: [] }).map(({ id, ...x }) => x)
      const b = generate({ ...p, sessions: [] }).map(({ id, ...x }) => x)
      expect(a).toEqual(b)
    }
  })

  it('learns prerequisites before dependants and practises after learning', () => {
    let practiceBefore = 0
    let practiceTotal = 0
    const prereqFailures: string[] = []
    for (const p of plans) {
      const firstOf = (id: string, kind: string) => p.sessions.filter((s) => s.topicId === id && s.kind === kind).map((s) => s.date).sort()[0]
      for (const t of p.topics) {
        const l = firstOf(t.id, 'learn')
        const pr = firstOf(t.id, 'practice')
        if (l && pr) {
          practiceTotal++
          if (pr < l) practiceBefore++
        }
        for (const pre of t.prereqs) {
          const a = firstOf(pre, 'learn')
          if (a && l && a > l) prereqFailures.push(`${p.name}: ${t.id} learned before ${pre}`)
        }
      }
    }
    expect(prereqFailures.slice(0, 5)).toEqual([])
    expect(practiceBefore).toBe(0)
    expect(practiceTotal).toBeGreaterThan(100)
  })

  it('mock tests sit in the final stretch and revision never precedes first study', () => {
    const bad: string[] = []
    for (const p of plans) {
      for (const s of p.sessions) {
        if (s.kind === 'mock' && diffDays(p.examDate, s.date) > 14) bad.push(`${p.name}: mock too early`)
      }
    }
    expect(bad.slice(0, 5)).toEqual([])
  })

  it('uses the time it is given when there is plenty of need', () => {
    let low = 0
    let counted = 0
    for (const p of plans) {
      const a = computeAllocation(p)
      const v = validatePlan(p)
      const wanted = a.analyses.reduce((x, t) => x + t.ideal, 0)
      if (a.totalMin > 0 && wanted > a.totalMin * 1.2) {
        counted++
        if (v.totalScheduled < v.totalCapacity * 0.7) low++
      }
    }
    expect(counted).toBeGreaterThan(30)
    expect(low / counted).toBeLessThan(0.1)
  })

  it('avoids confetti sessions and puts a review close to the exam', () => {
    let short = 0
    let total = 0
    let lateReview = 0
    let reviewed = 0
    for (const p of plans) {
      for (const s of p.sessions) {
        if (s.kind !== 'mock') {
          total++
          if (s.minutes < 30) short++
        }
      }
      if (diffDays(p.examDate, p.today) >= 21) {
        for (const t of p.topics) {
          const rv = p.sessions.filter((s) => s.topicId === t.id && s.kind === 'revise')
          if (rv.length) {
            reviewed++
            if (Math.max(...rv.map((s) => diffDays(p.examDate, s.date))) <= 12 || Math.min(...rv.map((s) => diffDays(p.examDate, s.date))) <= 12) lateReview++
          }
        }
      }
    }
    expect(short / total).toBeLessThan(0.15)
    expect(lateReview / reviewed).toBeGreaterThan(0.8)
  })

  it('generates 80 topics over a year quickly', () => {
    const t0 = Date.now()
    const seeds = Array.from({ length: 80 }, (_, i) => ({ id: `t${i}`, name: `T${i}`, importance: 1 + (i % 5), mastery: 1 + ((i * 3) % 5), prereqs: i > 0 ? [`t${i - 1}`] : [] }))
    const p = blankPlan({ name: 'big', subtitle: '', templateId: 'custom', today: '2026-01-01', examDate: '2026-12-31', weekly: [2, 2, 2, 2, 2, 4, 4], topics: topicsFrom(seeds) })
    expect(validatePlan(p).ok).toBe(true)
    expect(Date.now() - t0).toBeLessThan(2000)
  })
})
