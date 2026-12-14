import { describe, expect, it } from 'vitest'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { addDays, diffDays, fmtDay, fmtMin, range } from './dates'
import { baseOfKind, capacityMin, computeAllocation, generate, sessionsOn, studyDays } from './scheduler'
import { blankPlan, getTemplate, topicsFrom } from './templates'
import { validatePlan } from './validate'
import { toTopics } from '../lib/suggest'
import type { Plan } from './types'

const REPORT = process.env.REVIEW_REPORT ?? ''
const out: string[] = []
const log = (s = '') => out.push(s)

/** A reviewer's checklist for a generated plan. Returns problems, and writes a readable dump. */
function review(name: string, plan: Plan): string[] {
  const issues: string[] = []
  const v = validatePlan(plan)
  const a = computeAllocation(plan)
  const days = studyDays(plan)
  log(`\n=== ${name} ===`)
  log(`${plan.start} to ${plan.examDate}, ${days.length} study days, available ${fmtMin(v.totalCapacity)}, scheduled ${fmtMin(v.totalScheduled)} (${Math.round((v.totalScheduled / Math.max(1, v.totalCapacity)) * 100)}%), readiness ${Math.round(a.readiness * 100)}% ${a.status}`)
  if (!v.ok) issues.push(`${name}: availability check failed`)

  const byKind: Record<string, number> = {}
  for (const s of plan.sessions) byKind[s.kind] = (byKind[s.kind] ?? 0) + s.minutes
  log('minutes by type: ' + Object.entries(byKind).map(([k, m]) => `${k} ${fmtMin(m)}`).join(', '))

  log('\ntopic                                    rank score ideal target  sched  learn first      last       revise')
  for (const t of a.analyses) {
    const ss = plan.sessions.filter((s) => s.topicId === t.topic.id)
    const learns = ss.filter((s) => baseOfKind(plan, s.kind) === 'learn').map((s) => s.date).sort()
    const revs = ss.filter((s) => baseOfKind(plan, s.kind) === 'revise').map((s) => s.date).sort()
    const all = ss.map((s) => s.date).sort()
    const mins = ss.reduce((x, s) => x + s.minutes, 0)
    log(`${t.topic.name.slice(0, 40).padEnd(40)} ${String(t.rank).padStart(3)} ${t.score.toFixed(0).padStart(5)} ${fmtMin(t.ideal).padStart(5)} ${fmtMin(t.target).padStart(6)} ${fmtMin(mins).padStart(6)}  ${(learns[0] ?? '-').slice(5).padEnd(5)} ${(all[0] ?? '-').slice(5)}  ${(all[all.length - 1] ?? '-').slice(5)}  ${revs.map((d) => d.slice(5)).join(' ') || '-'}`)
    if (t.deferred) {
      log(`    (waiting: ${t.deferReason})`)
      if (ss.length) issues.push(`${name}: deferred topic "${t.topic.name}" still has sessions`)
      continue
    }
    if (t.effMastery < 4.5 && ss.length === 0) issues.push(`${name}: "${t.topic.name}" has no sessions`)
    if (t.effMastery < 3.5 && !ss.some((s) => baseOfKind(plan, s.kind) === 'learn' || baseOfKind(plan, s.kind) === 'practice')) issues.push(`${name}: weak topic "${t.topic.name}" has no learning or practice`)
    // prerequisites first
    // (sessions already done are history: a student may have skipped a prerequisite and started the next topic)
    const open = (id: string) => plan.sessions.filter((s) => s.topicId === id && !s.done && baseOfKind(plan, s.kind) === 'learn').map((s) => s.date).sort()[0]
    for (const pre of t.topic.prereqs) {
      const pl = open(pre)
      const mine = open(t.topic.id)
      if (pl && mine && pl > mine) issues.push(`${name}: "${t.topic.name}" is learned before its prerequisite`)
    }
    // revision should come close to the exam for topics that get a decent amount of time
    if (mins >= 120 && days.length >= 14 && revs.length && diffDays(plan.examDate, revs[revs.length - 1]) > 14) issues.push(`${name}: "${t.topic.name}" is last revised more than two weeks before the exam`)
  }

  // priority should drive time: a clearly higher-scoring topic should not get clearly less time than a lower one, unless it is already capped
  const inc = a.analyses.filter((t) => !t.deferred)
  for (let i = 0; i < inc.length; i++) {
    for (let j = i + 1; j < inc.length; j++) {
      const hi = inc[i]
      const lo = inc[j]
      if (hi.score > lo.score * 1.3 && hi.scheduled + 1 < lo.scheduled * 0.7 && hi.target < hi.ideal * 1.45) {
        const sh = plan.sessions.filter((s) => s.topicId === hi.topic.id).reduce((x, s) => x + s.minutes, 0)
        const sl = plan.sessions.filter((s) => s.topicId === lo.topic.id).reduce((x, s) => x + s.minutes, 0)
        if (sh < sl * 0.7) issues.push(`${name}: "${hi.topic.name}" (score ${hi.score.toFixed(0)}) gets less time than "${lo.topic.name}" (score ${lo.score.toFixed(0)})`)
      }
    }
  }

  // mock tests
  const mocks = plan.sessions.filter((s) => s.kind === 'mock')
  log(`\nmock tests: ${mocks.map((m) => `${m.date.slice(5)} (${diffDays(plan.examDate, m.date)}d before, ${fmtMin(m.minutes)})`).join(', ') || 'none'}`)
  for (const m of mocks) if (diffDays(plan.examDate, m.date) > 14) issues.push(`${name}: a mock test is more than two weeks before the exam`)

  // days
  let maxTopics = 0
  let idle = 0
  for (const d of days) {
    const cap = capacityMin(plan, d)
    const ss = sessionsOn(plan, d)
    const nt = new Set(ss.map((s) => s.topicId).filter(Boolean)).size
    if (nt > 4) log(`  busy day ${d}: ${nt} topics, ${fmtMin(ss.reduce((x, y) => x + y.minutes, 0))}: ${ss.map((x) => `${plan.topics.find((t) => t.id === x.topicId)?.name.slice(0, 14)} ${x.kind[0]}${x.minutes}`).join(', ')}`)
    maxTopics = Math.max(maxTopics, nt)
    if (cap >= 60 && ss.length === 0) idle++
  }
  log(`max different topics in one day: ${maxTopics}; days with 1h+ available and nothing planned: ${idle} of ${days.length}`)
  const busyOrdinary = days.filter((d) => diffDays(plan.examDate, d) > 3).map((d) => new Set(sessionsOn(plan, d).map((x) => x.topicId).filter(Boolean)).size)
  if (Math.max(0, ...busyOrdinary) > 5) issues.push(`${name}: ${Math.max(...busyOrdinary)} different topics on an ordinary day`)
  const tiny = plan.sessions.filter((s) => s.minutes < 30 && s.kind !== 'mock').length
  log(`sessions under 30 minutes: ${tiny} of ${plan.sessions.length}`)
  if (tiny > plan.sessions.length * 0.2) issues.push(`${name}: too many tiny sessions (${tiny})`)

  // events
  for (const e of plan.events ?? []) {
    for (let i = 0; i < e.days; i++) {
      const d = addDays(e.date, i)
      if (e.blocks >= 24 * 60 && plan.sessions.some((s) => s.date === d)) issues.push(`${name}: sessions planned during "${e.title}"`)
    }
  }

  log('\nfirst two weeks:')
  for (const d of range(plan.today, addDays(plan.today, 13)).filter((x) => x < plan.examDate)) {
    const ss = sessionsOn(plan, d)
    log(`  ${fmtDay(d).padEnd(11)} ${fmtMin(ss.reduce((x, s) => x + s.minutes, 0)).padStart(6)}/${fmtMin(capacityMin(plan, d)).padEnd(6)} ${ss.map((s) => `${plan.topics.find((t) => t.id === s.topicId)?.name.slice(0, 22) ?? 'MOCK'} [${s.kind} ${s.minutes}]`).join(' | ')}`)
  }
  log(issues.length ? `\nISSUES:\n  - ${issues.join('\n  - ')}` : '\nno issues found')
  return issues
}

const weekly = [1.5, 1.5, 1.5, 1.5, 1.5, 3, 3]

describe('plan review', () => {
  it('Physics preset, seven weeks', () => {
    const t = getTemplate('physics')
    const m: Record<string, number> = { units: 4, kin: 3, dyn: 2, energy: 2, circ: 2, waves: 3, thermo: 2, elec: 1, mag: 1, modern: 2 }
    const p = blankPlan({ name: 'Physics', subtitle: '', templateId: 'physics', today: '2026-10-26', examDate: '2026-12-14', weekly, topics: topicsFrom(t.topics, m), goal: 'exam' })
    expect(review('Physics preset', p)).toEqual([])
  })

  it('Coding interview preset, three weeks, tight', () => {
    const t = getTemplate('dsa')
    const m: Record<string, number> = { 'big-o': 4, arrays: 4, hash: 3, 'two-ptr': 2, linked: 3, stacks: 3, recursion: 2, trees: 2, graphs: 1, heaps: 1, sorting: 3, dp: 1, behav: 3, mocks: 2 }
    const p = blankPlan({ name: 'DSA', subtitle: '', templateId: 'dsa', today: '2026-10-26', examDate: '2026-11-16', weekly: [2, 2, 2, 2, 2, 4, 4], topics: topicsFrom(t.topics, m), goal: 'interview', prefs: { mocks: true, maxSession: 90 } })
    expect(review('Interview preset (tight)', p)).toEqual([])
  })

  it('From scratch: AI topics for a new subject, then custom edits, progress and a re-plan', () => {
    const file = new URL('./fixtures/ai-astro.json', import.meta.url)
    const ai = JSON.parse(readFileSync(file, 'utf8')) as { topics: { name: string; importance: number; prereqs: string[]; tasks?: string[] }[] }
    expect(ai.topics.length).toBeGreaterThanOrEqual(10)
    let topics = toTopics(ai.topics, [])
    const byName = (n: string) => topics.find((t) => t.name.startsWith(n))!
    // the student adjusts things
    byName('Galaxies').importance = 5
    byName('Celestial coordinate').mastery = 5
    byName('Blackbody').mastery = 1
    byName('Stellar spectra').mastery = 2
    byName('Stellar evolution').mastery = 2
    topics = topics.filter((t) => !t.name.startsWith('Time and seasons'))
    topics.forEach((t) => (t.prereqs = t.prereqs.filter((id) => topics.some((x) => x.id === id))))
    const project = { ...toTopics([{ name: 'Observing project', importance: 4, prereqs: [], tasks: [] }], topics)[0], mastery: 1 }
    project.prereqs = [byName('Telescopes').id]
    topics.push(project)
    const p = blankPlan({ name: 'Astronomy', subtitle: '', templateId: 'custom', today: '2026-10-26', examDate: '2026-12-05', weekly: [1, 1.5, 1, 1.5, 1, 3, 0], topics, goal: 'exam' })
    p.customKinds = [{ id: 'cpaper', label: 'Past paper', color: '#b69cff', base: 'practice', share: 30 }]
    p.events = [{ id: 'trip', title: 'Family trip', date: '2026-11-14', days: 3, color: '#ff9b5e', type: 'event', blocks: 24 * 60 }]
    p.sessions = generate(p)
    expect(review('Astronomy from scratch', p)).toEqual([])
    const customCount = p.sessions.filter((s) => s.kind === 'cpaper').length
    const practiceCount = p.sessions.filter((s) => baseOfKind(p, s.kind) === 'practice').length
    log(`custom "Past paper" sessions: ${customCount} of ${practiceCount} practice-type`)
    expect(customCount).toBeGreaterThan(0)

    // progress: finish about two thirds of the first ten days, miss the rest, move the date on and re-plan
    for (const s of p.sessions) {
      if (s.date < '2026-11-05' && s.topicId) {
        s.done = Math.random() < 2 / 3 ? true : false
      }
    }
    // deterministic: mark every other session done
    p.sessions.filter((s) => s.date < '2026-11-05').forEach((s, i) => {
      s.done = i % 3 !== 0
      const t = p.topics.find((x) => x.id === s.topicId)
      if (t && s.done) t.credit += s.minutes
    })
    p.today = '2026-11-05'
    p.sessions = p.sessions.filter((s) => s.date >= p.today || s.done)
    p.sessions = generate(p)
    expect(review('Astronomy after progress and a re-plan', p)).toEqual([])
    expect(validatePlan(p).ok).toBe(true)
  })

  it('writes the report', () => {
    if (REPORT) {
      writeFileSync(REPORT, out.join('\n'))
      expect(existsSync(REPORT)).toBe(true)
    }
    expect(out.length).toBeGreaterThan(0)
  })
})
