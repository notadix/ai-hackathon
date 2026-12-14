import { describe, expect, it } from 'vitest'
import { computeAllocation, generate } from './scheduler'
import { profilePlans } from './templates'
import { validatePlan } from './validate'

describe('availability guarantee', () => {
  const plans = profilePlans()

  it('has at least three sample profiles', () => {
    expect(plans.length).toBeGreaterThanOrEqual(3)
  })

  for (const p of plans) {
    it(`${p.name}: scheduled time never exceeds stated availability`, () => {
      const v = validatePlan(p)
      expect(v.checks.filter((c) => !c.pass)).toEqual([])
      expect(v.ok).toBe(true)
      for (const d of v.days) expect(d.scheduled).toBeLessThanOrEqual(d.capacity)
      expect(v.totalScheduled).toBeLessThanOrEqual(v.totalCapacity)
      expect(v.totalScheduled).toBeGreaterThan(0)
    })

    it(`${p.name}: includes learn, practice and revise sessions`, () => {
      const kinds = new Set(p.sessions.map((s) => s.kind))
      expect(kinds.has('learn')).toBe(true)
      expect(kinds.has('practice')).toBe(true)
      expect(kinds.has('revise')).toBe(true)
    })
  }

  it('Meera is triaged: some topics are deferred and the plan still fits', () => {
    const meera = plans.find((p) => p.name.startsWith('Meera'))!
    const a = computeAllocation(meera)
    expect(a.analyses.some((x) => x.deferred)).toBe(true)
  })

  it('weaker and more important topics get more time than strong light ones', () => {
    const aisha = plans.find((p) => p.name.startsWith('Aisha'))!
    const a = computeAllocation(aisha)
    expect(a.byId.recursion.score).toBeGreaterThan(a.byId.vars.score)
  })

  it('a topic is first learned after its prerequisites are first learned', () => {
    const rohan = plans.find((p) => p.name.startsWith('Rohan'))!
    const firstLearn = (id: string) => rohan.sessions.filter((s) => s.topicId === id && s.kind === 'learn').map((s) => s.date).sort()[0]
    for (const t of rohan.topics) {
      for (const pre of t.prereqs) {
        const a = firstLearn(pre)
        const b = firstLearn(t.id)
        if (a && b) expect(a <= b).toBe(true)
      }
    }
  })

  it('planning preferences are respected', () => {
    const p = structuredClone(plans.find((x) => x.name.startsWith('Rohan'))!)
    p.prefs = { maxSession: 30, mocks: false, bufferPct: 20 }
    p.sessions = generate(p)
    expect(p.sessions.some((s) => s.kind === 'mock')).toBe(false)
    expect(Math.max(...p.sessions.filter((s) => s.kind === 'learn' || s.kind === 'practice').map((s) => s.minutes))).toBeLessThanOrEqual(45)
    expect(validatePlan(p).ok).toBe(true)
  })

  it('changing hours per day and per date still yields a valid plan', () => {
    const p = structuredClone(plans.find((x) => x.name.startsWith('Aisha'))!)
    p.weekly = [0, 2, 0, 2, 0, 0, 3]
    p.overrides['2026-09-26'] = 4
    p.overrides['2026-09-27'] = 0
    p.sessions = generate(p)
    const v = validatePlan(p)
    expect(v.ok).toBe(true)
    expect(p.sessions.filter((s) => s.date === '2026-09-27')).toEqual([])
    expect(v.days.find((d) => d.date === '2026-09-26')!.capacity).toBe(240)
  })

  it('regenerating after a mastery change stays within availability', () => {
    const rohan = structuredClone(plans.find((p) => p.name.startsWith('Rohan'))!)
    rohan.today = '2026-09-28'
    rohan.sessions = rohan.sessions.map((s, i) => (s.date < rohan.today && i % 2 === 0 ? { ...s, done: true } : s))
    rohan.topics[4].mastery = 3
    rohan.sessions = generate(rohan)
    expect(validatePlan(rohan).ok).toBe(true)
  })
})

describe('edge cases', () => {
  const base = { name: 'edge', subtitle: '', templateId: 'custom', weekly: [1, 1, 1, 1, 1, 1, 1] }
  it('handles an empty topic list', async () => {
    const { blankPlan } = await import('./templates')
    const p = blankPlan({ ...base, today: '2026-09-01', examDate: '2026-09-20', topics: [] })
    expect(p.sessions).toEqual([])
    const a = computeAllocation(p)
    expect(Number.isFinite(a.readiness)).toBe(true)
    expect(validatePlan(p).ok).toBe(true)
  })
  it('handles zero available hours', async () => {
    const { blankPlan, topicsFrom } = await import('./templates')
    const p = blankPlan({ ...base, weekly: [0, 0, 0, 0, 0, 0, 0], today: '2026-09-01', examDate: '2026-09-20', topics: topicsFrom([{ id: 'a', name: 'A', importance: 3, mastery: 2 }]) })
    expect(p.sessions).toEqual([])
    expect(validatePlan(p).ok).toBe(true)
    expect(computeAllocation(p).analyses[0].deferred).toBe(true)
  })
  it('handles an exam tomorrow and an exam today', async () => {
    const { blankPlan, topicsFrom } = await import('./templates')
    const topics = topicsFrom([{ id: 'a', name: 'A', importance: 3, mastery: 2 }, { id: 'b', name: 'B', importance: 5, mastery: 1 }])
    const tomorrow = blankPlan({ ...base, today: '2026-09-01', examDate: '2026-09-02', topics })
    expect(validatePlan(tomorrow).ok).toBe(true)
    expect(tomorrow.sessions.every((s) => s.date === '2026-09-01')).toBe(true)
    const today = blankPlan({ ...base, today: '2026-09-02', examDate: '2026-09-02', topics })
    expect(today.sessions).toEqual([])
    expect(computeAllocation(today).status).toBe('done')
  })
})
