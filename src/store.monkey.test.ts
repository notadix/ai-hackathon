import { describe, expect, it } from 'vitest'
import { addDays } from './engine/dates'
import { ALL_TEMPLATES, blankPlan, topicsFrom } from './engine/templates'
import { validatePlan } from './engine/validate'
import { useStore } from './store'

// Random sequences of the actions a student can take. After any action that reports success the plan must still
// respect the stated hours, and after a regenerate it must always be valid.
let seed = 2024
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32)
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)]
const int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1))

const detail = (fin: ReturnType<typeof useStore.getState>['plans'][number]) => {
  const vv = validatePlan(fin)
  return JSON.stringify({ today: fin.today, fails: vv.checks.filter((c) => !c.pass).map((c) => c.detail), over: vv.days.filter((d) => !d.ok).slice(0, 3), done: fin.sessions.filter((x) => x.done).length, locked: fin.sessions.filter((x) => x.locked).length, events: fin.events?.length ?? 0 })
}

describe('store monkey test', () => {
  it('keeps plans valid under random edits', () => {
    const s = () => useStore.getState()
    let regenerated = 0
    let moves = 0
    for (let run = 0; run < 200; run++) {
      const tpl = pick(ALL_TEMPLATES)
      const today = addDays('2026-09-01', int(0, 30))
      const plan = blankPlan({
        name: tpl.name,
        subtitle: 'monkey',
        templateId: tpl.id,
        today,
        examDate: addDays(today, int(5, 90)),
        weekly: Array.from({ length: 7 }, () => pick([0, 0.5, 1, 1.5, 2, 3, 4])),
        topics: topicsFrom(tpl.topics),
      })
      s().addPlan(plan)
      const id = plan.id
      for (let step = 0; step < 25; step++) {
        const p = s().plans.find((x) => x.id === id)!
        const wasValid = validatePlan(p).ok
        const action = int(0, 13)
        let reported: { ok: boolean } | null = null
        if (action === 0 && p.topics.length) s().setMastery(id, pick(p.topics).id, int(1, 5))
        else if (action === 1 && p.topics.length) s().setImportance(id, pick(p.topics).id, int(1, 5))
        else if (action === 2) s().setWeekly(id, int(0, 6), pick([0, 0.5, 1, 2, 5]))
        else if (action === 3) s().setOverride(id, addDays(today, int(0, 20)), pick([0, 1, 2, null]))
        else if (action === 4) s().setPrefs(id, { maxSession: pick([30, 45, 60, 90, 120]), bufferPct: int(0, 30), mocks: rnd() < 0.5 })
        else if (action === 5) s().addEvent(id, { title: 'e', date: addDays(today, int(0, 40)), days: int(1, 3), color: '#fff', type: 'event', blocks: pick([0, 30, 60, 600]) })
        else if (action === 6 && p.sessions.length) {
          reported = s().moveSession(id, pick(p.sessions).id, addDays(today, int(-2, 60)))
          moves++
        } else if (action === 7 && p.sessions.length) s().toggleDone(id, pick(p.sessions).id)
        else if (action === 8 && p.sessions.length) s().removeSession(id, pick(p.sessions).id)
        else if (action === 9 && p.sessions.length) reported = s().updateSession(id, pick(p.sessions).id, { minutes: pick([15, 30, 45, 600, 7, 0, -15]), date: rnd() < 0.5 ? addDays(today, int(0, 40)) : undefined })
        else if (action === 10 && p.topics.length) reported = s().addSession(id, { date: addDays(today, int(0, 40)), topicId: pick(p.topics).id, kind: pick(['learn', 'practice', 'revise', 'mock']), minutes: pick([15, 30, 60, 500]) })
        else if (action === 11) {
          s().regenerate(id)
          regenerated++
          expect(validatePlan(s().plans.find((x) => x.id === id)!).ok, `valid after regenerate (run ${run}, step ${step}) ${detail(s().plans.find((x) => x.id === id)!)}`).toBe(true)
        } else if (action === 12) s().undo()
        else if (action === 13 && p.topics.length > 1) s().patch(id, (pl) => { pl.topics = pl.topics.slice(1); pl.topics.forEach((t) => (t.prereqs = t.prereqs.filter((q) => pl.topics.some((x) => x.id === q)))) })
        const after = s().plans.find((x) => x.id === id)
        if (!after) continue
        if (reported?.ok && wasValid) expect(validatePlan(after).ok, `still valid after accepted edit (action ${action}, run ${run}, step ${step})`).toBe(true)
      }
      s().regenerate(id)
      const fin = s().plans.find((x) => x.id === id)!
      expect(validatePlan(fin).ok, detail(fin)).toBe(true)
    }
    expect(regenerated).toBeGreaterThan(10)
    expect(moves).toBeGreaterThan(10)
  }, 120000)
})
