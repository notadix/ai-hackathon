import { addDays, dow, range } from './dates'
import { DEFAULT_PREFS, type Allocation, type Kind, type Plan, type PlanPrefs, type Session, type Topic, type TopicAnalysis } from './types'

export const prefsOf = (plan: Plan): PlanPrefs => ({ ...DEFAULT_PREFS, ...plan.prefs })

const Q = 15
const r15 = (n: number) => Math.round(n / Q) * Q
const f15 = (n: number) => Math.floor(n / Q) * Q
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n))
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)

export const uid = () => Math.random().toString(36).slice(2, 10)

/** minutes the student stated they can give on this date */
export function capacityMin(plan: Plan, date: string): number {
  const h = plan.overrides[date] ?? plan.weekly[dow(date)] ?? 0
  return f15(Math.max(0, Math.max(0, h) * 60 - blockedMin(plan, date)))
}

/** study time taken away by events (an exam in another subject, a trip) */
export function blockedMin(plan: Plan, date: string): number {
  let b = 0
  for (const e of plan.events ?? []) {
    if (e.blocks > 0 && date >= e.date && date <= addDays(e.date, Math.max(1, e.days) - 1)) b += e.blocks
  }
  return b
}

/** days on which study can happen: today up to the day before the exam */
export function studyDays(plan: Plan): string[] {
  const end = addDays(plan.examDate, -1)
  if (plan.today > end) return []
  return range(plan.today, end)
}

/** minutes a topic would ideally need, from importance and how weak the student is */
export function idealOf(importance: number, mastery: number): number {
  const w = (6 - mastery) / 5
  const m = importance / 5
  return r15((60 + 240 * Math.pow(w, 1.1)) * (0.6 + 0.8 * m))
}

export function effMastery(t: Topic): number {
  const ideal = idealOf(t.importance, t.mastery)
  const gain = Math.min(1, t.credit / Math.max(ideal, 1)) * (5 - t.mastery) * 0.7
  return Math.min(5, t.mastery + gain)
}

/** The same priority formula the planner uses, exposed for the landing page demo. */
export function scoreFor(importance: number, mastery: number, daysLeft: number, prereqBoost = 0): number {
  const pressure = daysLeft <= 0 ? 1 : 1 / (1 + daysLeft / 21)
  const w = (6 - mastery) / 5
  return 100 * (importance / 5) * Math.pow(w, 1.25) * (1 + prereqBoost) * (0.7 + 0.6 * pressure)
}

function keptSessions(plan: Plan): Session[] {
  return plan.sessions.filter((s) => s.date >= plan.today && (s.done || s.locked))
}

function remainingCap(plan: Plan, days: string[], kept: Session[]): number[] {
  return days.map((d) => {
    const used = sum(kept.filter((s) => s.date === d).map((s) => s.minutes))
    return Math.max(0, capacityMin(plan, d) - used)
  })
}

export function computeAllocation(plan: Plan): Allocation {
  const days = studyDays(plan)
  const kept = keptSessions(plan)
  const rem = remainingCap(plan, days, kept)
  const totalMin = sum(rem)
  const daysLeft = days.length
  const pressure = daysLeft === 0 ? 1 : 1 / (1 + daysLeft / 21)
  const pressureFactor = 0.7 + 0.6 * pressure

  // mock tests are reserved first
  const keptMocks = kept.filter((s) => s.kind === 'mock').length
  const prefs = prefsOf(plan)
  let mockCount = 0
  let mockLen = 0
  if (prefs.mocks && plan.topics.length > 0 && daysLeft >= 7 && totalMin >= 420) {
    mockCount = clamp(Math.round(daysLeft / 12), 1, 3)
    mockLen = totalMin >= 1500 ? 120 : 90
    while (mockCount > 0 && mockCount * mockLen > totalMin * 0.18) {
      if (mockLen > 60) mockLen = 60
      else mockCount--
    }
    mockCount = Math.max(0, mockCount - keptMocks)
  }
  const mockMin = mockCount * mockLen
  const bufferMin = f15((totalMin * clamp(prefs.bufferPct, 0, 40)) / 100)
  const allocMin = Math.max(0, totalMin - mockMin - bufferMin)

  const base = plan.topics.map((t) => {
    const eff = effMastery(t)
    const w = (6 - eff) / 5
    const m = t.importance / 5
    const dependents = plan.topics.filter((o) => o.prereqs.includes(t.id) && o.mastery <= 3).length
    const prereqBoost = Math.min(0.24, 0.08 * dependents)
    const score = 100 * m * Math.pow(w, 1.25) * (1 + prereqBoost) * pressureFactor
    return {
      topic: t,
      eff,
      w,
      m,
      prereqBoost,
      score,
      ideal: idealOf(t.importance, eff),
      floor: eff >= 4.5 ? 30 : eff >= 3.5 ? 45 : 60,
    }
  })
  const order = [...base].sort((a, b) => b.score - a.score)

  // triage: keep topics while their minimum fits
  const accepted = new Set<string>()
  let floorSum = 0
  const deferReason: Record<string, string> = {}
  for (const b of order) {
    if (floorSum + b.floor <= allocMin) {
      accepted.add(b.topic.id)
      floorSum += b.floor
    } else {
      deferReason[b.topic.id] =
        'Not enough hours left. Every hour is committed to topics with a higher priority score.'
    }
  }

  // water-filling allocation weighted by score^k
  const k = 1 + 1.2 * pressure
  const alloc: Record<string, number> = {}
  const capOf: Record<string, number> = {}
  for (const b of order) {
    if (!accepted.has(b.topic.id)) continue
    alloc[b.topic.id] = b.floor
    capOf[b.topic.id] = Math.max(b.floor, b.ideal * 1.5)
  }
  let R = allocMin - floorSum
  for (let it = 0; it < 10 && R >= Q; it++) {
    const open = order.filter((b) => accepted.has(b.topic.id) && alloc[b.topic.id] < capOf[b.topic.id])
    if (!open.length) break
    const wsum = sum(open.map((b) => Math.pow(b.score, k)))
    let used = 0
    for (const b of open) {
      const add = (R * Math.pow(b.score, k)) / wsum
      const next = Math.min(capOf[b.topic.id], alloc[b.topic.id] + add)
      used += next - alloc[b.topic.id]
      alloc[b.topic.id] = next
    }
    R -= used
  }
  for (const id of Object.keys(alloc)) alloc[id] = Math.max(f15(alloc[id]), 30)

  const scheduledBy: Record<string, number> = {}
  for (const s of plan.sessions) {
    if (s.topicId && s.date >= plan.today && !s.done) scheduledBy[s.topicId] = (scheduledBy[s.topicId] ?? 0) + s.minutes
  }
  const keptBy: Record<string, number> = {}
  for (const s of kept) if (s.topicId && !s.done) keptBy[s.topicId] = (keptBy[s.topicId] ?? 0) + s.minutes

  const allocSum = sum(Object.values(alloc))
  const analyses: TopicAnalysis[] = order.map((b, i) => {
    const id = b.topic.id
    const isIn = accepted.has(id)
    const target = Math.max(0, (alloc[id] ?? 0) - (keptBy[id] ?? 0))
    let learn = 0
    let practice = 0
    let revise = 0
    if (isIn) {
      const rv = clamp(0.15 + 0.07 * (b.eff - 1) + 0.1 * pressure, 0.15, 0.5)
      revise = b.eff >= 4.5 ? target : r15(target * rv)
      const core = target - revise
      const learnShare = b.eff >= 4.5 ? 0 : 0.2 + 0.4 * b.w
      learn = r15(core * learnShare)
      practice = Math.max(0, core - learn)
      if (b.eff < 4.5 && target >= 45) {
        // avoid confetti: fold slivers under 30 minutes into a neighbouring session type
        if (revise > 0 && revise < 30) {
          practice += revise
          revise = 0
        }
        if (learn > 0 && learn < 30) {
          practice += learn
          learn = 0
        }
        if (practice > 0 && practice < 30 && learn > 0) {
          learn += practice
          practice = 0
        }
      }
    }
    const sched = scheduledBy[id] ?? 0
    const projected = Math.min(5, b.eff + Math.min(1, sched / Math.max(b.ideal, 1)) * (5 - b.eff) * 0.8)
    return {
      topic: b.topic,
      rank: i + 1,
      weakness: b.w,
      importanceN: b.m,
      prereqBoost: b.prereqBoost,
      pressureFactor,
      score: b.score,
      ideal: b.ideal,
      floor: b.floor,
      target,
      learn,
      practice,
      revise,
      effMastery: b.eff,
      deferred: !isIn,
      deferReason: deferReason[id],
      scheduled: sched,
      projected,
      share: isIn && allocSum ? (alloc[id] ?? 0) / allocSum : 0,
    }
  })

  // every plan keeps some revision: if folding removed all of it, turn one block of the top topic into recall
  if (analyses.filter((a) => !a.deferred).length >= 2 && sum(analyses.map((a) => a.revise)) === 0) {
    const t = analyses.find((a) => !a.deferred && a.target >= 60 && (a.practice >= 30 || a.learn >= 30))
    if (t) {
      if (t.practice >= 30) t.practice -= 30
      else t.learn -= 30
      t.revise += 30
    }
  }

  const byId: Record<string, TopicAnalysis> = {}
  for (const a of analyses) byId[a.topic.id] = a
  const wsum = sum(plan.topics.map((t) => t.importance)) || 1
  const readiness = sum(analyses.map((a) => a.topic.importance * a.projected)) / 5 / wsum
  const currentReadiness = sum(analyses.map((a) => a.topic.importance * a.effMastery)) / 5 / wsum
  const status: Allocation['status'] =
    daysLeft === 0 ? 'done' : readiness >= 0.75 ? 'on-track' : readiness >= 0.55 ? 'tight' : 'at-risk'

  return {
    analyses,
    byId,
    pressure,
    daysLeft,
    totalMin,
    mockMin,
    mockCount,
    mockLen,
    bufferMin,
    allocMin,
    spareMin: Math.max(0, allocMin - allocSum),
    readiness,
    currentReadiness,
    status,
  }
}

function chunks(total: number, max: number): number[] {
  const out: number[] = []
  let r = total
  while (r > 0) {
    if (r <= max + Q) {
      out.push(r)
      r = 0
    } else {
      out.push(max)
      r -= max
    }
  }
  return out
}

const MOCK_TARGETS: Record<number, number[]> = { 1: [4], 2: [8, 3], 3: [12, 7, 3] }

/** Build sessions from today to the exam. Past, done and locked sessions are kept as they are. */
export function generate(plan: Plan): Session[] {
  const alloc = computeAllocation(plan)
  const days = studyDays(plan)
  const n = days.length
  const past = plan.sessions.filter((s) => s.date < plan.today)
  const kept = keptSessions(plan)
  const rem = remainingCap(plan, days, kept)
  const out: Session[] = []
  const topicDays = new Map<string, Set<number>>()
  const mark = (tid: string | null, idx: number) => {
    if (!tid) return
    if (!topicDays.has(tid)) topicDays.set(tid, new Set())
    topicDays.get(tid)!.add(idx)
  }
  const dayIndex = new Map(days.map((d, i) => [d, i]))
  const dayTopics = new Map<number, Set<string>>()
  // the last three days are a review sweep across topics, so they may be busier than ordinary days
  const dayLimit = days.map((d, i) => clamp(Math.ceil(capacityMin(plan, d) / 55), 2, 4) + (days.length - i <= 3 ? 3 : 0))
  const noteDay = (idx: number, tid: string | null) => {
    if (!tid || idx < 0) return
    if (!dayTopics.has(idx)) dayTopics.set(idx, new Set())
    dayTopics.get(idx)!.add(tid)
  }
  for (const s of kept) {
    mark(s.topicId, dayIndex.get(s.date) ?? -1)
    noteDay(dayIndex.get(s.date) ?? -1, s.topicId)
  }
  const crowded = (idx: number, tid: string) => {
    const set = dayTopics.get(idx)
    return !!set && !set.has(tid) && set.size >= dayLimit[idx]
  }

  const emit = (idx: number, topicId: string | null, kind: Kind, minutes: number) => {
    out.push({ id: uid(), date: days[idx], topicId, kind, minutes, done: false, locked: false })
    mark(topicId, idx)
    noteDay(idx, topicId)
  }

  // 1. mock tests close to the exam
  if (alloc.mockCount > 0 && n > 0) {
    const targets = MOCK_TARGETS[alloc.mockCount] ?? []
    for (const t of targets) {
      const goal = clamp(n - t, 0, n - 1)
      for (const len of [alloc.mockLen, 60]) {
        let placed = false
        for (let off = 0; off <= 5 && !placed; off++) {
          for (const idx of off === 0 ? [goal] : [goal - off, goal + off]) {
            if (idx >= 0 && idx < n && n - idx <= 14 && rem[idx] >= len) {
              rem[idx] -= len
              emit(idx, null, 'mock', len)
              placed = true
              break
            }
          }
        }
        if (placed) break
      }
    }
  }

  // 2. learn and practice, interleaved by priority
  const maxSession = Math.max(30, f15(prefsOf(plan).maxSession))
  const included = alloc.analyses.filter((a) => !a.deferred)
  const rankIdx = new Map(included.map((a, i) => [a.topic.id, i]))
  const keyBase = new Map<string, number>(included.map((a, i) => [a.topic.id, i]))
  // relax until every topic sits after its prerequisites (the passes cap guards against cycles)
  // a prerequisite only blocks when it still has learning to do
  const needsLearning = new Set(included.filter((a) => a.learn > 0).map((a) => a.topic.id))
  for (let pass = 0; pass < included.length + 1; pass++) {
    let changed = false
    for (const a of included) {
      for (const p of a.topic.prereqs) {
        if (needsLearning.has(p) && keyBase.get(p)! >= keyBase.get(a.topic.id)!) {
          keyBase.set(a.topic.id, keyBase.get(p)! + 0.5)
          changed = true
        }
      }
    }
    if (!changed) break
  }
  type Chunk = { topicId: string; kind: Kind; minutes: number; key: number; step: number }
  const list: Chunk[] = []
  for (const a of included) {
    // learn and practice alternate, so what was learned gets used soon after
    const L = chunks(a.learn, maxSession)
    const P = chunks(a.practice, maxSession)
    const steps: { kind: Kind; minutes: number }[] = []
    let li = 0
    let pi = 0
    while (li < L.length || pi < P.length) {
      const lDone = li / Math.max(1, L.length)
      const pDone = pi / Math.max(1, P.length)
      if (li < L.length && (pi >= P.length || lDone <= pDone)) steps.push({ kind: 'learn', minutes: L[li++] })
      else steps.push({ kind: 'practice', minutes: P[pi++] })
    }
    steps.forEach((s, i) =>
      list.push({ topicId: a.topic.id, kind: s.kind, minutes: s.minutes, key: keyBase.get(a.topic.id)! + 1.6 * i, step: i }),
    )
  }
  list.sort((a, b) => a.key - b.key)

  const coreTotal = sum(list.map((c) => c.minutes))
  let cum = 0
  let W = n - 1
  for (let i = 0; i < n; i++) {
    cum += rem[i]
    if (cum >= coreTotal / 0.8) {
      W = i
      break
    }
  }
  const coreCap = rem.map((r, i) => (i <= W ? r : 0))

  const lastCore = new Map<string, number>()
  const lastLearn = new Map<string, number>()
  const firstLearn = new Map<string, number>()
  const prereqsOf = new Map(included.map((a) => [a.topic.id, a.topic.prereqs]))
  let cursor = 0
  const place = (tid: string, kind: Kind, minutes: number, from: number, cap: number[], strict: boolean) => {
    const minRest = strict ? 30 : Q
    let left = minutes
    let idx = Math.max(from, 0)
    let last = -1
    let firstIdx = -1
    while (left > 0 && idx < n) {
      const c = cap[idx]
      if (c < Q || (c < 30 && left > c) || (strict && crowded(idx, tid))) {
        idx++
        continue
      }
      const take = Math.min(left, c)
      if (take < left && left - take < minRest) {
        // avoid splitting a block into a sliver (the relaxed pass accepts 15 minute pieces)
        idx++
        continue
      }
      cap[idx] -= take
      if (cap !== rem) rem[idx] -= take
      emit(idx, tid, kind, take)
      left -= take
      if (firstIdx < 0) firstIdx = idx
      last = idx
      if (cap[idx] < Q) idx++
    }
    return { last, left, first: firstIdx }
  }
  const leftovers: { tid: string; kind: Kind; minutes: number }[] = []
  for (const c of list) {
    while (cursor < n && coreCap[cursor] < Q) cursor++
    let from =
      c.kind === 'practice' && lastLearn.has(c.topicId) ? Math.max(cursor, lastLearn.get(c.topicId)! + 1) : cursor
    if (c.kind === 'learn') {
      for (const pre of prereqsOf.get(c.topicId) ?? []) {
        const f = firstLearn.get(pre)
        if (f !== undefined) from = Math.max(from, f)
      }
    }
    let r = place(c.topicId, c.kind, c.minutes, from, coreCap, true)
    if (r.left > 0 && c.kind === 'practice' && lastLearn.has(c.topicId)) {
      r = { ...place(c.topicId, c.kind, r.left, lastLearn.get(c.topicId)!, coreCap, true), last: r.last }
    }
    if (r.left > 0) leftovers.push({ tid: c.topicId, kind: c.kind, minutes: r.left })
    if (r.last >= 0) {
      lastCore.set(c.topicId, Math.max(lastCore.get(c.topicId) ?? -1, r.last))
      if (c.kind === 'learn') {
        lastLearn.set(c.topicId, Math.max(lastLearn.get(c.topicId) ?? -1, r.last))
        if (!firstLearn.has(c.topicId) && 'first' in r && (r as { first: number }).first >= 0) firstLearn.set(c.topicId, (r as { first: number }).first)
      }
    }
  }
  // anything the 85% rule blocked can use the full remaining capacity
  for (const lo of leftovers) {
    // first try to keep the day focused, and only then accept a busier day
    let r = place(lo.tid, lo.kind, lo.minutes, lastCore.get(lo.tid) ?? 0, rem, true)
    if (r.left > 0) r = { ...place(lo.tid, lo.kind, r.left, lastCore.get(lo.tid) ?? 0, rem, false), last: r.last, first: r.first }
    if (r.last >= 0) lastCore.set(lo.tid, Math.max(lastCore.get(lo.tid) ?? -1, r.last))
  }

  // 3. spaced revision: gaps expand, and the last review lands close to the exam
  for (const a of included) {
    const rc = chunks(a.revise, 30)
    const k = rc.length
    // topics that need no learning or practice are revised later, not on day one
    const base = lastCore.get(a.topic.id) ?? Math.floor(n * 0.2)
    const first = Math.min(n - 1, Math.max(0, base) + 2)
    const last = Math.max(first, n - 2 - ((rankIdx.get(a.topic.id) ?? 0) % 7))
    rc.forEach((m, j) => {
      const target = clamp(k === 1 ? last : Math.round(first + (last - first) * ((2 ** j - 1) / (2 ** (k - 1) - 1))), 0, n - 1)
      const minIdx = Math.max(base, 0)
      const same = topicDays.get(a.topic.id)
      let best = -1
      let bestScore = Infinity
      for (let idx = minIdx; idx < n; idx++) {
        if (rem[idx] < Math.min(m, 30)) continue
        const score = Math.abs(idx - target) + (same?.has(idx) ? 2.5 : 0) + (crowded(idx, a.topic.id) ? 8 : 0) - (idx > target ? 0.1 : 0)
        if (score < bestScore) {
          bestScore = score
          best = idx
        }
      }
      if (best < 0) return
      const take = Math.min(m, rem[best])
      rem[best] -= take
      emit(best, a.topic.id, 'revise', take)
    })
  }

  // repair pass: if a late placement let a dependant start before its prerequisite, swap the two sessions' topics
  for (let pass = 0; pass < included.length * 2; pass++) {
    let changed = false
    const earliest = (id: string) => out.filter((x) => x.topicId === id && x.kind === 'learn').sort((x, y) => x.date.localeCompare(y.date))[0]
    for (const a of included) {
      for (const pre of a.topic.prereqs) {
        const t = earliest(a.topic.id)
        const q = earliest(pre)
        if (t && q && t.date < q.date) {
          const tmp = t.topicId
          t.topicId = q.topicId
          q.topicId = tmp
          changed = true
        }
      }
    }
    // practice never comes before the first learning of the same topic: swap their roles
    for (const a of included) {
      const l = earliest(a.topic.id)
      const pr = out.filter((x) => x.topicId === a.topic.id && x.kind === 'practice').sort((x, y) => x.date.localeCompare(y.date))[0]
      if (l && pr && pr.date < l.date) {
        l.kind = 'practice'
        pr.kind = 'learn'
        changed = true
      }
    }
    if (!changed) break
  }

  // custom session types take a share of their base type's new sessions, spread evenly
  for (const ck of plan.customKinds ?? []) {
    const share = clamp(ck.share, 0, 100)
    if (share <= 0) continue
    const pool = out.filter((x) => x.kind === ck.base).sort((x, y) => x.date.localeCompare(y.date))
    const take = Math.round((pool.length * share) / 100)
    for (let i = 0; i < take; i++) pool[Math.floor(((i + 0.5) * pool.length) / take)].kind = ck.id
  }

  return [...past, ...kept, ...out]
}

/** Sessions of a date in reading order: learn, practice, revise, mock */
export const KIND_ORDER: Record<Kind, number> = { learn: 0, practice: 1, revise: 2, mock: 3 }
/** the built in type a session behaves as (custom types name their base) */
export function baseOfKind(plan: Plan, id: string): Kind {
  if (id in KIND_ORDER) return id as Kind
  return plan.customKinds?.find((c) => c.id === id)?.base ?? 'practice'
}
export function sessionsOn(plan: Plan, date: string): Session[] {
  return plan.sessions
    .filter((s) => s.date === date)
    .sort((a, b) => KIND_ORDER[baseOfKind(plan, a.kind)] - KIND_ORDER[baseOfKind(plan, b.kind)] || a.kind.localeCompare(b.kind) || (a.topicId ?? '').localeCompare(b.topicId ?? ''))
}

export function usedMin(plan: Plan, date: string): number {
  return sum(plan.sessions.filter((s) => s.date === date).map((s) => s.minutes))
}
