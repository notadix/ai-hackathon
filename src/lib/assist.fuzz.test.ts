import { describe, expect, it } from 'vitest'
import { addDays } from '../engine/dates'
import { planStats, reviewPlan, suggestPrefs } from '../engine/critique'
import { computeAllocation } from '../engine/scheduler'
import { ALL_TEMPLATES, blankPlan, topicsFrom } from '../engine/templates'
import { validatePlan } from '../engine/validate'
import { askCoach, enrichTopic, estimateMastery, explainPlan, suggestSettings } from './assist'

// With no server running, every AI call fails, so this exercises the built-in answers on many shapes of plan and input.
let seed = 7
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32)
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)]

const TEXTS = [
  '',
  '   ',
  'I am weak at recursion',
  'only 1 hour on Sunday',
  'no study on Friday',
  'what should I do tonight?',
  '😀😀😀',
  'a'.repeat(3000),
  '<script>alert(1)</script> weak at everything',
  'every Monday 3 hours and I struggle with the first topic',
  'quiz 2/10. confident in the last topic. weak at the first one.',
  'DROP TABLE plans; --',
  'Je suis nul en maths',
  '0 hours on Saturday, 25 hours on Sunday',
]

describe('AI layer on many plans and inputs', () => {
  it('never throws and keeps its outputs in range', async () => {
    let checked = 0
    for (const tpl of ALL_TEMPLATES) {
      for (let run = 0; run < 2; run++) {
        const today = addDays('2026-09-01', Math.floor(rnd() * 20))
        const days = pick([0, 1, 3, 8, 21, 60, 120])
        const weekly = Array.from({ length: 7 }, () => pick([0, 0, 0.5, 1, 2, 4]))
        const plan = blankPlan({
          name: tpl.name,
          subtitle: 'fuzz',
          templateId: tpl.id,
          today,
          examDate: addDays(today, days),
          weekly,
          topics: topicsFrom(tpl.topics).map((t) => ({ ...t, mastery: 1 + Math.floor(rnd() * 5), importance: 1 + Math.floor(rnd() * 5) })),
        })
        // some plans lose all topics, some have sessions marked done in the past
        if (run === 1 && rnd() < 0.3) {
          plan.topics = []
          plan.sessions = []
        }
        const alloc = computeAllocation(plan)
        const v = validatePlan(plan)

        const findings = reviewPlan(plan, alloc, v)
        expect(findings.length).toBeGreaterThan(0)
        const stats = planStats(plan, alloc)
        expect(stats.missedPct).toBeGreaterThanOrEqual(0)
        expect(stats.missedPct).toBeLessThanOrEqual(100)
        const s = suggestPrefs(plan, alloc)
        expect([30, 45, 60, 90, 120]).toContain(s.prefs.maxSession)
        expect(s.prefs.bufferPct).toBeGreaterThanOrEqual(0)
        expect(s.prefs.bufferPct).toBeLessThanOrEqual(30)

        const ex = await explainPlan(plan, alloc)
        expect(ex.summary.length).toBeGreaterThan(0)
        expect((await suggestSettings(plan, alloc)).reason.length).toBeGreaterThan(0)

        for (const text of [pick(TEXTS), pick(TEXTS)]) {
          const c = await askCoach(plan, text)
          expect(typeof c.message).toBe('string')
          for (const m of c.mastery ?? []) {
            expect(m.value).toBeGreaterThanOrEqual(1)
            expect(m.value).toBeLessThanOrEqual(5)
            expect(plan.topics.some((t) => t.id === m.id)).toBe(true)
          }
          if (c.weekly) {
            expect(c.weekly.day).toBeGreaterThanOrEqual(0)
            expect(c.weekly.day).toBeLessThanOrEqual(6)
          }
          const e = await estimateMastery(plan, text)
          for (const i of e.items) {
            expect(i.to).toBeGreaterThanOrEqual(1)
            expect(i.to).toBeLessThanOrEqual(5)
            expect(i.to).not.toBe(i.from)
          }
        }
        if (plan.topics.length) {
          const en = await enrichTopic(plan, plan.topics[0].id)
          expect(en!.tasks.length).toBeGreaterThan(0)
        } else {
          expect(await enrichTopic(plan, 'nope')).toBeNull()
        }
        checked++
      }
    }
    expect(checked).toBeGreaterThan(20)
  }, 60000)
})
