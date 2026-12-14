import { useMemo } from 'react'
import { computeAllocation } from '../engine/scheduler'
import { validatePlan } from '../engine/validate'
import type { Plan } from '../engine/types'
import { useStore } from '../store'

export function useDerived(plan: Plan) {
  const alloc = useMemo(() => computeAllocation(plan), [plan])
  const validation = useMemo(() => validatePlan(plan), [plan])
  return { alloc, validation }
}

export function applyCoach(planId: string, r: import('../engine/coach').CoachResult) {
  const s = useStore.getState()
  if (!r.ok) {
    s.toast(r.message, 'error')
    return
  }
  if (!r.mastery?.length && !r.weekly && !r.override) {
    // advice only: nothing in the plan changes
    s.toast(r.message, 'info')
    return
  }
  s.patch(planId, (p) => {
    r.mastery?.forEach((m) => {
      const t = p.topics.find((x) => x.id === m.id)
      if (t) {
        t.mastery = m.value
        t.credit = 0
      }
    })
    if (r.weekly) p.weekly[r.weekly.day] = r.weekly.hours
    if (r.override) p.overrides[r.override.date] = r.override.hours
  })
  s.toast(r.message, 'ok')
}

export const statusText = {
  'on-track': 'On track',
  tight: 'Tight',
  'at-risk': 'At risk',
  done: 'Finished',
} as const

export const statusColor = {
  'on-track': 'var(--ok)',
  tight: 'var(--revise)',
  'at-risk': 'var(--danger)',
  done: 'var(--fg-2)',
} as const
