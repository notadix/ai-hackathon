import type { Plan } from '../engine/types'

export interface User {
  id: string
  name: string
  email: string
}

export interface Prefs {
  theme?: 'dark' | 'light'
  themeMode?: 'dark' | 'light' | 'system'
  accentOn?: boolean
  accent?: string
  density?: 'comfortable' | 'compact'
  weekStart?: 'mon' | 'sun'
  onboarded?: boolean
  widgets?: string[]
  sizes?: Record<string, 1 | 2>
  activeId?: string | null
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, { credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, ...init })
  } catch {
    throw new Error('Cannot reach the server. Is it running?')
  }
  const text = await res.text()
  let data: unknown = {}
  try {
    data = text ? JSON.parse(text) : {}
  } catch {
    /* ignore */
  }
  if (!res.ok) throw Object.assign(new Error((data as { error?: string }).error ?? `Request failed (${res.status})`), { status: res.status })
  return data as T
}

export interface AiTopicsBody {
  goal: string
  existing: string[]
  count: number
  type?: string
}

type Byo = { provider: string; key: string; model?: string } | null
const aiHeaders = (byo: Byo): Record<string, string> =>
  byo ? { 'Content-Type': 'application/json', 'X-AI-Provider': byo.provider, 'X-AI-Key': byo.key, ...(byo.model ? { 'X-AI-Model': byo.model } : {}) } : { 'Content-Type': 'application/json' }

export const api = {
  aiStatus: () => call<{ provider: string | null; model?: string }>('/api/ai/status'),
  aiTopics: (body: AiTopicsBody, byo: Byo) =>
    call<{ topics: { name: string; importance: number; prereqs: string[]; tasks?: string[] }[] }>('/api/ai/topics', {
      method: 'POST',
      body: JSON.stringify(body),
      headers: aiHeaders(byo),
    }),
  aiAssist: <T>(task: string, context: unknown, byo: Byo) =>
    call<{ result: T; cached?: boolean }>('/api/ai/assist', { method: 'POST', body: JSON.stringify({ task, context }), headers: aiHeaders(byo) }),
  me: () => call<{ user: User | null; prefs?: Prefs | null; plans?: Plan[] }>('/api/me'),
  changePassword: (current: string, next: string) => call<{ ok: true }>('/api/password', { method: 'POST', body: JSON.stringify({ current, next }) }),
  deleteAccount: (password: string) => call<{ ok: true }>('/api/account', { method: 'DELETE', body: JSON.stringify({ password }) }),
  signup: (b: { name: string; email: string; password: string }) => call<{ user: User }>('/api/signup', { method: 'POST', body: JSON.stringify(b) }),
  login: (b: { email: string; password: string }) => call<{ user: User }>('/api/login', { method: 'POST', body: JSON.stringify(b) }),
  logout: () => call<{ ok: true }>('/api/logout', { method: 'POST' }),
  savePlan: (p: Plan) => call<{ ok: true }>(`/api/plans/${p.id}`, { method: 'PUT', body: JSON.stringify(p) }),
  deletePlan: (id: string) => call<{ ok: true }>(`/api/plans/${id}`, { method: 'DELETE' }),
  savePrefs: (p: Prefs) => call<{ ok: true }>('/api/prefs', { method: 'PUT', body: JSON.stringify(p) }),
}
