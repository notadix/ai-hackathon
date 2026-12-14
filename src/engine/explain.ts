import { diffDays, fmtMin } from './dates'
import { baseOfKind } from './scheduler'
import type { Allocation, Plan, Session, TopicAnalysis } from './types'

const level = (v: number) => (v >= 0.8 ? 'very high' : v >= 0.6 ? 'high' : v >= 0.4 ? 'moderate' : 'low')

/** Plain language reasons for a topic, written from the score breakdown so they never contradict it. */
export function topicWhy(a: TopicAnalysis, total: number, alloc: Allocation): string[] {
  if (a.deferred) {
    return [
      `Ranked ${a.rank} of ${total} (score ${a.score.toFixed(0)}), but the hours ran out before it.`,
      a.deferReason ?? '',
      'Add hours or move the exam date and regenerate to bring it back in.',
    ].filter(Boolean)
  }
  const out: string[] = []
  out.push(
    `Ranked ${a.rank} of ${total} with a priority score of ${a.score.toFixed(0)}, so it receives ${(a.share * 100).toFixed(0)}% of your study time (${fmtMin(a.learn + a.practice + a.revise)}).`,
  )
  out.push(
    `Your mastery is ${a.effMastery.toFixed(1)} of 5, so weakness is ${level(a.weakness)}. ${
      a.weakness >= 0.6 ? 'More of its time goes to learning and practice.' : 'Most of its time goes to practice and revision.'
    }`,
  )
  out.push(`Importance is ${a.topic.importance} of 5, which makes its weight in the exam ${level(a.importanceN)}.`)
  if (a.prereqBoost > 0) {
    out.push(`Other topics build on it and are still weak, so its score is raised by ${(a.prereqBoost * 100).toFixed(0)}% and it is scheduled earlier.`)
  }
  out.push(
    `${alloc.daysLeft} study days remain. Time pressure is ${(alloc.pressure * 100).toFixed(0)}%, which ${
      alloc.pressure > 0.5 ? 'concentrates hours on the highest scoring topics' : 'leaves room to spread hours across topics'
    }.`,
  )
  return out
}

export function sessionWhy(plan: Plan, alloc: Allocation, s: Session): string {
  const days = diffDays(plan.examDate, s.date)
  const base = baseOfKind(plan, s.kind)
  const custom = plan.customKinds?.find((c) => c.id === s.kind)
  const prefix = custom ? `${custom.label} counts as ${base} time here. ` : ''
  return prefix + whyBase(plan, alloc, s, base, days)
}

function whyBase(plan: Plan, alloc: Allocation, s: Session, kind: string, days: number): string {
  if (kind === 'mock') {
    return `A timed mock ${days} days before the exam. It shows which topics still leak marks while there is time to fix them.`
  }
  const a = s.topicId ? alloc.byId[s.topicId] : undefined
  if (!a) return 'Scheduled from your availability.'
  const name = a.topic.name
  if (kind === 'learn') {
    const pre = a.topic.prereqs.map((p) => plan.topics.find((t) => t.id === p)?.name).filter(Boolean)
    return `${name} is ranked ${a.rank} of ${alloc.analyses.length}. Learning comes first so practice has something to build on.${
      pre.length ? ` It sits after ${pre.join(' and ')}, which it depends on.` : ''
    }`
  }
  if (kind === 'practice') {
    return `Practice follows learning by at least a day. At mastery ${a.effMastery.toFixed(1)} of 5, hands on questions are the fastest way to move ${name} up.`
  }
  return `Spaced revision: ${name} comes back after a gap so it sticks. ${
    a.topic.importance >= 4 ? 'It is heavily examined, so it returns again close to the exam.' : 'It is lighter in the exam, so it returns less often.'
  } ${days} days remain.`
}

export function practiceTask(plan: Plan, s: Session): string | null {
  if (baseOfKind(plan, s.kind) !== 'practice' || !s.topicId) return null
  const t = plan.topics.find((x) => x.id === s.topicId)
  if (!t?.tasks?.length) return null
  const same = plan.sessions
    .filter((x) => x.topicId === s.topicId && baseOfKind(plan, x.kind) === 'practice')
    .sort((a, b) => a.date.localeCompare(b.date))
  const i = Math.max(0, same.findIndex((x) => x.id === s.id))
  return t.tasks[i % t.tasks.length]
}

export function headline(plan: Plan, alloc: Allocation): string {
  if (alloc.status === 'done') return 'The exam date has arrived. Good luck.'
  const top = alloc.analyses.filter((a) => !a.deferred).slice(0, 2).map((a) => a.topic.name)
  const dropped = alloc.analyses.filter((a) => a.deferred).length
  const parts = [`${alloc.daysLeft} days left and ${fmtMin(alloc.totalMin)} available.`]
  if (top.length) parts.push(`${top.join(' and ')} get the most time.`)
  if (dropped) parts.push(`${dropped} lower priority topic${dropped > 1 ? 's' : ''} had to wait.`)
  return parts.join(' ')
}
