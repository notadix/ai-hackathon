import { describe, expect, it } from 'vitest'
import { reviewPlan, planStats, suggestPrefs } from '../engine/critique'
import { computeAllocation } from '../engine/scheduler'
import { profilePlans } from '../engine/templates'
import { validatePlan } from '../engine/validate'
import { askCoach, enrichTopic, estimateMastery, explainPlan, suggestSettings } from './assist'

// No server is running in these tests, so every AI call fails and the built-in answers are what is checked.
const [aisha, rohan, meera] = profilePlans()

describe('plan review without AI', () => {
  it('always returns at least one finding', () => {
    for (const p of [aisha, rohan, meera]) {
      const f = reviewPlan(p, computeAllocation(p), validatePlan(p))
      expect(f.length).toBeGreaterThan(0)
      for (const x of f) expect(x.text.length).toBeGreaterThan(10)
    }
  })

  it('warns when topics were deferred', () => {
    const alloc = computeAllocation(meera)
    const f = reviewPlan(meera, alloc, validatePlan(meera))
    if (alloc.analyses.some((a) => a.deferred)) expect(f.some((x) => x.level === 'warn' && /did not fit/.test(x.text))).toBe(true)
  })
})

describe('setting suggestions without AI', () => {
  it('suggests shorter sessions and more buffer after many missed sessions', () => {
    const p = structuredClone(aisha)
    p.today = p.sessions[Math.floor(p.sessions.length * 0.6)].date
    p.sessions.forEach((s) => (s.done = false))
    const alloc = computeAllocation(p)
    expect(planStats(p, alloc).missedPct).toBeGreaterThan(40)
    const s = suggestPrefs(p, alloc)
    expect(s.changed).toBe(true)
    expect(s.prefs.maxSession).toBeLessThanOrEqual(45)
    expect(s.prefs.bufferPct).toBeGreaterThan(p.prefs?.bufferPct ?? 8)
    expect(s.prefs.bufferPct).toBeLessThanOrEqual(20)
  })

  it('falls back to the built-in suggestion when AI fails', async () => {
    const r = await suggestSettings(aisha, computeAllocation(aisha))
    expect(r.source).toBe('builtin')
    expect(r.reason.length).toBeGreaterThan(10)
  })
})

describe('AI layer fallbacks', () => {
  it('coach: rules still handle plain updates', async () => {
    const r = await askCoach(aisha, 'only 1 hour on Sunday')
    expect(r.ok).toBe(true)
    expect(r.source).toBe('builtin')
    expect(r.override?.hours).toBe(1)
  })

  it('coach: an unclear message falls back to the rule message instead of failing', async () => {
    const r = await askCoach(aisha, 'what should I focus on tonight?')
    expect(r.ok).toBe(false)
    expect(r.source).toBe('builtin')
    expect(r.message.length).toBeGreaterThan(10)
  })

  it('mastery notes: sentences are read with the rules', async () => {
    const r = await estimateMastery(aisha, 'I am weak at recursion. Feeling confident in sorting.')
    expect(r.source).toBe('builtin')
    const rec = r.items.find((i) => /recursion/i.test(i.name))
    expect(rec).toBeTruthy()
    expect(rec!.to).toBeLessThan(rec!.from)
    for (const i of r.items) expect(i.to).toBeGreaterThanOrEqual(1)
  })

  it('explanation: built-in text from the real scores', async () => {
    const alloc = computeAllocation(aisha)
    const e = await explainPlan(aisha, alloc)
    expect(e.source).toBe('builtin')
    expect(e.summary).toMatch(/days left/)
    expect(Object.keys(e.topics).length).toBeGreaterThan(0)
  })

  it('topic details: general tasks, no invented prerequisites', async () => {
    const e = await enrichTopic(aisha, aisha.topics[0].id)
    expect(e!.source).toBe('builtin')
    expect(e!.tasks.length).toBe(3)
    expect(e!.prereqs).toEqual([])
    expect(e!.importance).toBeNull()
  })
})
