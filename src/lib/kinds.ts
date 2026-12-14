import { KIND_DEFAULT_COLOR, KIND_LABEL, KINDS, type Kind, type KindId, type Plan } from '../engine/types'

export interface KindInfo {
  id: KindId
  label: string
  color: string
  builtin: boolean
  /** how the planner treats it: its own type for built in ones, the base type for custom ones */
  base: Kind
}

const isBuiltin = (id: string): id is Kind => (KINDS as string[]).includes(id)

/** every session type of a plan: the four built in ones, then the student's own */
export function allKinds(plan: Plan | null | undefined): KindInfo[] {
  const builtin: KindInfo[] = KINDS.map((k) => ({
    id: k,
    label: plan?.kinds?.[k]?.label?.trim() || KIND_LABEL[k],
    color: plan?.kinds?.[k]?.color || KIND_DEFAULT_COLOR[k],
    builtin: true,
    base: k,
  }))
  const custom: KindInfo[] = (plan?.customKinds ?? []).map((c) => ({ id: c.id, label: c.label || 'Custom', color: c.color, builtin: false, base: c.base }))
  return [...builtin, ...custom]
}

export const labelOf = (plan: Plan | null | undefined, id: KindId): string => {
  if (isBuiltin(id)) return plan?.kinds?.[id]?.label?.trim() || KIND_LABEL[id]
  return plan?.customKinds?.find((c) => c.id === id)?.label || 'Session'
}

export const colorOf = (plan: Plan | null | undefined, id: KindId): string => {
  if (isBuiltin(id)) return plan?.kinds?.[id]?.color || KIND_DEFAULT_COLOR[id]
  return plan?.customKinds?.find((c) => c.id === id)?.color || '#9aa3b2'
}

const hex = /^#[0-9a-f]{6}$/i

/** A darker twin of the chosen colour so it stays readable on the light theme. */
export function forLight(c: string): string {
  if (!hex.test(c)) return c
  const n = parseInt(c.slice(1), 16)
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v * 0.62))
  return '#' + ch.map((v) => v.toString(16).padStart(2, '0')).join('')
}

/** CSS variables that recolour the built in session types for the active plan. */
export function kindVars(plan: Plan | null | undefined, theme: 'dark' | 'light'): Record<string, string> {
  const out: Record<string, string> = {}
  for (const k of KINDS) {
    const c = plan?.kinds?.[k]?.color
    if (c && hex.test(c)) out[`--${k}`] = theme === 'light' ? forLight(c) : c
  }
  return out
}

/** Rules that give each custom session type its own `k-<id>` colour class. Ids are generated slugs, so this is safe to inline. */
export function kindCss(plan: Plan | null | undefined, theme: 'dark' | 'light'): string {
  return (plan?.customKinds ?? [])
    .filter((c) => /^[a-z][a-z0-9]{2,20}$/.test(c.id) && hex.test(c.color))
    .map((c) => `.k-${c.id}{--k:${theme === 'light' ? forLight(c.color) : c.color}}`)
    .join('')
}

export const SWATCHES = ['#7ba8ff', '#4fd6a0', '#f2b95c', '#ff7d8f', '#b69cff', '#5fd3e6', '#ff9b5e', '#c4d96b', '#f08bd2', '#9aa3b2']
