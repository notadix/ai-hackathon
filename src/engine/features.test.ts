import { describe, expect, it } from 'vitest'
import { ALL_TEMPLATES, blankPlan, profilePlans, topicsFrom } from './templates'
import { baseOfKind, capacityMin, generate, sessionsOn } from './scheduler'
import { validatePlan } from './validate'
import { addDays } from './dates'
import type { Plan } from './types'

const base = (): Plan =>
  blankPlan({
    name: 'f',
    subtitle: '',
    templateId: 'custom',
    today: '2026-09-01',
    examDate: '2026-10-13',
    weekly: [2, 2, 2, 2, 2, 3, 3],
    topics: topicsFrom([
      { id: 'a', name: 'A', importance: 5, mastery: 1 },
      { id: 'b', name: 'B', importance: 4, mastery: 2 },
      { id: 'c', name: 'C', importance: 3, mastery: 2 },
      { id: 'd', name: 'D', importance: 3, mastery: 3 },
    ]),
  })

describe('templates', () => {
  it('every preset builds a valid plan with consistent prerequisites', () => {
    for (const t of ALL_TEMPLATES) {
      const topics = topicsFrom(t.topics)
      const ids = new Set(topics.map((x) => x.id))
      expect(ids.size).toBe(topics.length)
      for (const x of topics) for (const pre of x.prereqs) expect(ids.has(pre), `${t.id}: ${x.id} needs ${pre}`).toBe(true)
      if (!topics.length) continue
      const p = blankPlan({ name: t.name, subtitle: '', templateId: t.id, today: '2026-09-01', examDate: '2026-10-20', weekly: t.weekly, topics, goal: t.goal })
      expect(validatePlan(p).ok, t.id).toBe(true)
      expect(p.sessions.length, t.id).toBeGreaterThan(0)
    }
  })

  it('no preset carries a preloaded date', () => {
    for (const t of ALL_TEMPLATES) expect('examDate' in t).toBe(false)
  })

  it('the sample students still use the assessment date', () => {
    for (const p of profilePlans()) expect(p.examDate).toBe('2026-10-24')
  })
})

describe('custom session types', () => {
  it('take their share of the base type and keep the plan valid', () => {
    const p = base()
    p.customKinds = [{ id: 'cpaper', label: 'Past paper', color: '#b69cff', base: 'practice', share: 50 }]
    p.sessions = generate(p)
    const practice = p.sessions.filter((s) => baseOfKind(p, s.kind) === 'practice')
    const custom = p.sessions.filter((s) => s.kind === 'cpaper')
    expect(custom.length).toBeGreaterThan(0)
    expect(Math.abs(custom.length - practice.length / 2)).toBeLessThanOrEqual(1)
    expect(validatePlan(p).ok).toBe(true)
  })

  it('share 0 creates none, and unknown kinds behave as practice when sorting', () => {
    const p = base()
    p.customKinds = [{ id: 'cnone', label: 'None', color: '#5fd3e6', base: 'learn', share: 0 }]
    p.sessions = generate(p)
    expect(p.sessions.some((s) => s.kind === 'cnone')).toBe(false)
    expect(baseOfKind(p, 'cnone')).toBe('learn')
    expect(baseOfKind(p, 'missing')).toBe('practice')
    const day = p.sessions[0].date
    expect(sessionsOn(p, day).length).toBeGreaterThan(0)
  })

  it('survive regeneration for sessions you pinned', () => {
    const p = base()
    p.customKinds = [{ id: 'cflash', label: 'Flashcards', color: '#c4d96b', base: 'revise', share: 100 }]
    p.sessions = generate(p)
    const pinned = p.sessions.find((s) => s.kind === 'cflash')!
    pinned.locked = true
    p.sessions = generate(p)
    expect(p.sessions.some((s) => s.id === pinned.id)).toBe(true)
    expect(validatePlan(p).ok).toBe(true)
  })
})

describe('events', () => {
  it('take study time away on the days they cover and the plan respects it', () => {
    const p = base()
    const day = '2026-09-10'
    const before = capacityMin(p, day)
    p.events = [{ id: 'e1', title: 'Trip', date: day, days: 3, color: '#ff9b5e', type: 'event', blocks: 120 }]
    expect(capacityMin(p, day)).toBe(Math.max(0, before - 120))
    expect(capacityMin(p, addDays(day, 2))).toBeLessThan(capacityMin(base(), addDays(day, 2)) + 1)
    expect(capacityMin(p, addDays(day, 3))).toBe(capacityMin(base(), addDays(day, 3)))
    p.sessions = generate(p)
    expect(validatePlan(p).ok).toBe(true)
  })

  it('an all-day block empties the day', () => {
    const p = base()
    p.events = [{ id: 'e2', title: 'Exam elsewhere', date: '2026-09-15', days: 1, color: '#ff7d8f', type: 'deadline', blocks: 24 * 60 }]
    p.sessions = generate(p)
    expect(p.sessions.filter((s) => s.date === '2026-09-15')).toEqual([])
  })

  it('informational events (no blocked time) change nothing', () => {
    const p = base()
    const baseline = generate({ ...p, sessions: [] }).map(({ id, ...x }) => x)
    p.events = [{ id: 'e3', title: 'Milestone', date: '2026-09-20', days: 1, color: '#7ba8ff', type: 'milestone', blocks: 0 }]
    expect(generate({ ...p, sessions: [] }).map(({ id, ...x }) => x)).toEqual(baseline)
  })
})
