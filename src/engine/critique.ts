import { diffDays, fmtMin } from './dates'
import { baseOfKind, prefsOf } from './scheduler'
import type { Allocation, Plan, PlanPrefs } from './types'
import type { Validation } from './validate'

export interface Finding {
  level: 'warn' | 'info'
  text: string
}

const names = (list: string[]) => (list.length <= 3 ? list.join(', ') : `${list.slice(0, 3).join(', ')} and ${list.length - 3} more`)

/** Rule based plan review. It is the offline version of the AI second opinion and always runs first. */
export function reviewPlan(plan: Plan, alloc: Allocation, v: Validation): Finding[] {
  const out: Finding[] = []
  if (!v.ok) out.push({ level: 'warn', text: 'Some days or weeks hold more than your available time. Regenerate the plan or add hours.' })

  const deferred = alloc.analyses.filter((a) => a.deferred).map((a) => a.topic.name)
  if (deferred.length) out.push({ level: 'warn', text: `${names(deferred)} did not fit in your hours. Add time or move the date to bring ${deferred.length > 1 ? 'them' : 'it'} back.` })

  const thin = alloc.analyses.filter((a) => !a.deferred && a.effMastery <= 2 && a.topic.importance >= 4 && a.share < 0.06).map((a) => a.topic.name)
  if (thin.length) out.push({ level: 'warn', text: `${names(thin)} ${thin.length > 1 ? 'are' : 'is'} weak and heavily examined but gets under 6% of your time.` })

  const late = alloc.analyses
    .filter((a) => !a.deferred && a.topic.importance >= 4)
    .filter((a) => {
      const last = plan.sessions.filter((s) => s.topicId === a.topic.id).map((s) => s.date).sort().at(-1)
      return last ? diffDays(plan.examDate, last) > 10 : false
    })
    .map((a) => a.topic.name)
  if (late.length && alloc.daysLeft > 14) out.push({ level: 'info', text: `${names(late)} ${late.length > 1 ? 'are' : 'is'} not revisited in the last ten days before the exam. A late review helps recall.` })

  if (prefsOf(plan).mocks && alloc.mockCount === 0 && alloc.daysLeft >= 14) out.push({ level: 'info', text: 'No mock test is planned. A timed run near the end shows which topics still leak marks.' })

  const worst = [...v.weeks].filter((w) => w.capacity > 0).sort((a, b) => b.scheduled / b.capacity - a.scheduled / a.capacity)[0]
  if (worst && worst.scheduled / worst.capacity > 0.97 && v.weeks.length > 2) out.push({ level: 'info', text: `One week is almost completely full (${fmtMin(worst.scheduled)} of ${fmtMin(worst.capacity)}). A single missed day would push sessions out.` })

  if (alloc.status === 'at-risk') out.push({ level: 'warn', text: 'Projected readiness is low for the time left. Focus on the top ranked topics first.' })
  else if (alloc.status === 'tight') out.push({ level: 'info', text: 'The schedule is tight but workable. Keep the buffer free for catch-up.' })

  if (!out.length) out.push({ level: 'info', text: 'The plan looks balanced: it fits your hours, covers the weak topics and keeps room before the exam.' })
  return out
}

export interface PlanStats {
  missedPct: number
  doneOnTimePct: number
  sessionsPerDay: number
  status: Allocation['status']
}

/** How the schedule has been going so far, used to suggest settings. */
export function planStats(plan: Plan, alloc: Allocation): PlanStats {
  const past = plan.sessions.filter((s) => s.date < plan.today)
  const done = past.filter((s) => s.done).length
  const days = new Set(plan.sessions.map((s) => s.date)).size
  return {
    missedPct: past.length ? Math.round(((past.length - done) / past.length) * 100) : 0,
    doneOnTimePct: past.length ? Math.round((done / past.length) * 100) : 100,
    sessionsPerDay: days ? Math.round((plan.sessions.length / days) * 10) / 10 : 0,
    status: alloc.status,
  }
}

export interface PrefSuggestion {
  prefs: PlanPrefs
  reason: string
  changed: boolean
}

/** Rule based setting suggestion, the offline version of the AI one. */
export function suggestPrefs(plan: Plan, alloc: Allocation): PrefSuggestion {
  const cur = prefsOf(plan)
  const s = planStats(plan, alloc)
  const next = { ...cur }
  let reason = 'Your settings already suit how the plan is going. Nothing to change.'
  if (s.missedPct >= 40) {
    next.maxSession = Math.min(cur.maxSession, 45)
    next.bufferPct = Math.min(20, cur.bufferPct + 8)
    reason = `You missed ${s.missedPct}% of past sessions. Shorter sessions and a bigger buffer make the plan easier to keep.`
  } else if (s.missedPct >= 20) {
    next.bufferPct = Math.min(20, cur.bufferPct + 4)
    reason = `You missed ${s.missedPct}% of past sessions. A slightly bigger buffer leaves room to catch up.`
  } else if (s.missedPct < 10 && s.status === 'on-track' && cur.bufferPct > 8 && s.doneOnTimePct >= 90) {
    next.bufferPct = Math.max(5, cur.bufferPct - 4)
    reason = `You are keeping up (${s.doneOnTimePct}% done), so some buffer can go back into study time.`
  }
  return { prefs: next, reason, changed: next.maxSession !== cur.maxSession || next.bufferPct !== cur.bufferPct || next.mocks !== cur.mocks }
}

/** A compact, factual picture of the plan for the AI second opinion. */
export function reviewContext(plan: Plan, alloc: Allocation, v: Validation, findings: Finding[]) {
  return {
    goal: plan.goal?.target ? `${plan.name}: ${plan.goal.target}` : plan.name,
    daysLeft: alloc.daysLeft,
    readiness: Math.round(alloc.readiness * 100),
    findings: findings.map((f) => f.text),
    topics: alloc.analyses.slice(0, 40).map((a) => ({
      name: a.topic.name.slice(0, 60),
      mastery: Math.round(a.effMastery * 10) / 10,
      importance: a.topic.importance,
      plannedMinutes: Math.round(a.learn + a.practice + a.revise),
      deferred: a.deferred,
    })),
    weeks: v.weeks.slice(0, 30).map((w) => ({ scheduled: w.scheduled, capacity: w.capacity })),
    mocks: plan.sessions.filter((s) => baseOfKind(plan, s.kind) === 'mock').length,
  }
}
