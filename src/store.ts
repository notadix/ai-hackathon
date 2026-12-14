import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { addDays, fmtDay, setWeekStartsOnSunday } from './engine/dates'
import { tintFor } from './lib/appearance'
import { capacityMin, generate, studyDays, uid } from './engine/scheduler'
import { profilePlans } from './engine/templates'
import type { CalEvent, CustomKind, Kind, KindStyle, Plan, PlanPrefs, Session, Topic } from './engine/types'
import { labelOf } from './lib/kinds'
import { api, type User } from './lib/api'
import { markSaved } from './lib/sync'

export type Theme = 'dark' | 'light'
export type ThemeMode = Theme | 'system'

interface Look {
  themeMode: ThemeMode
  accentOn: boolean
  accent: string
  density: 'comfortable' | 'compact'
  weekStart: 'mon' | 'sun'
}

/** Applies the look to the page and returns the theme that is actually showing. */
function paint(l: Look): Theme {
  const theme: Theme = l.themeMode === 'system' ? (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : l.themeMode
  const root = document.documentElement
  root.dataset.theme = theme
  root.dataset.density = l.density
  setWeekStartsOnSunday(l.weekStart === 'sun')
  if (l.accentOn) {
    const t = tintFor(l.accent, theme)
    root.style.setProperty('--tint', t.tint)
    root.style.setProperty('--on-tint', t.onTint)
  } else {
    root.style.removeProperty('--tint')
    root.style.removeProperty('--on-tint')
  }
  return theme
}
export type WidgetId = 'countdown' | 'readiness' | 'week' | 'today' | 'priorities' | 'coach' | 'audit' | 'heat' | 'checkin' | 'goals'

export const DEFAULT_WIDGETS: WidgetId[] = ['countdown', 'readiness', 'week', 'today', 'priorities', 'checkin', 'goals', 'coach', 'audit', 'heat']
export const DEFAULT_SIZES: Record<WidgetId, 1 | 2> = {
  countdown: 1,
  readiness: 1,
  week: 2,
  today: 2,
  priorities: 2,
  coach: 2,
  audit: 1,
  heat: 1,
  checkin: 1,
  goals: 1,
}

interface Toast {
  id: number
  text: string
  tone: 'info' | 'error' | 'ok'
  action?: { label: string; run: () => void }
}

interface UndoEntry {
  planId: string
  label: string
  snapshot: Plan
}

export interface FocusState {
  planId: string
  sid: string
  total: number
  endsAt: number
  pausedLeft: number | null
}

interface State {
  user: User | null
  guest: boolean
  ready: boolean
  sync: 'idle' | 'saving' | 'saved' | 'error'
  bootstrap: () => Promise<void>
  authenticate: (mode: 'login' | 'signup', f: { name?: string; email: string; password: string }) => Promise<void>
  signOut: () => Promise<void>
  deleteAccount: (password: string) => Promise<void>
  continueAsGuest: () => void
  setSync: (s: State['sync']) => void
  theme: Theme
  themeMode: ThemeMode
  accentOn: boolean
  accent: string
  density: 'comfortable' | 'compact'
  weekStart: 'mon' | 'sun'
  setAppearance: (p: Partial<Look>) => void
  plans: Plan[]
  activeId: string | null
  widgets: WidgetId[]
  sizes: Record<WidgetId, 1 | 2>
  toasts: Toast[]
  paletteOpen: boolean

  setTheme: (t: Theme) => void
  toggleTheme: () => void
  setPalette: (v: boolean) => void
  toast: (text: string, tone?: Toast['tone'], action?: Toast['action']) => void
  undoStack: UndoEntry[]
  snap: (planId: string, label: string) => void
  undo: () => void
  focus: FocusState | null
  startFocus: (planId: string, sid: string) => void
  pauseFocus: () => void
  resumeFocus: () => void
  stopFocus: () => void
  dismissToast: (id: number) => void
  setWidgets: (w: WidgetId[]) => void
  toggleSize: (w: WidgetId) => void
  resetWidgets: () => void

  addSamples: () => void
  removeSamples: () => void
  onboarded: boolean
  setOnboarded: (v: boolean) => void
  setActive: (id: string) => void
  addPlan: (p: Plan) => void
  deletePlan: (id: string) => void
  patch: (id: string, fn: (p: Plan) => void, dirty?: boolean) => void
  regenerate: (id: string) => { moved: number; missed: number }
  toggleDone: (id: string, sid: string) => void
  toggleLock: (id: string, sid: string) => void
  removeSession: (id: string, sid: string) => void
  moveSession: (id: string, sid: string, date: string) => { ok: boolean; reason?: string }
  addFromDeferred: (id: string, topicId: string, date: string) => { ok: boolean; reason?: string }
  setWeekly: (id: string, day: number, hours: number) => void
  setOverride: (id: string, date: string, hours: number | null) => void
  updateSession: (id: string, sid: string, patch: { minutes?: number; kind?: string; topicId?: string | null; date?: string }) => { ok: boolean; reason?: string }
  addSession: (id: string, s: { date: string; topicId: string | null; kind: string; minutes: number }) => { ok: boolean; reason?: string }
  setKind: (id: string, kind: Kind, style: KindStyle | null) => void
  setPrefs: (id: string, prefs: Partial<PlanPrefs>) => void
  duplicatePlan: (id: string) => void
  addEvent: (id: string, e: Omit<CalEvent, 'id'>) => void
  updateEvent: (id: string, eid: string, patch: Partial<CalEvent>) => void
  removeEvent: (id: string, eid: string) => void
  setCustomKinds: (id: string, kinds: CustomKind[]) => void
  toggleWidget: (w: WidgetId) => void
  setMastery: (id: string, topicId: string, v: number) => void
  setImportance: (id: string, topicId: string, v: number) => void
  setToday: (id: string, date: string) => void
}

let toastId = 1

const validMinutes = (m: number) => Number.isInteger(m) && m > 0 && m % 15 === 0 && m <= 480

const usedOn = (p: Plan, date: string, ignore?: string) =>
  p.sessions.filter((s) => s.date === date && s.id !== ignore).reduce((a, s) => a + s.minutes, 0)

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      user: null,
      guest: false,
      ready: false,
      sync: 'idle',
      setSync: (sync) => set({ sync }),
      deleteAccount: async (password) => {
        await api.deleteAccount(password)
        markSaved([])
        set({ user: null, guest: false, plans: [], activeId: null, sync: 'idle', onboarded: false })
      },
      continueAsGuest: () => {
        set({ guest: true })
      },
      bootstrap: async () => {
        try {
          const me = await api.me()
          if (!me.user) {
            set({ ready: true })
            return
          }
          const prefs = me.prefs ?? {}
          const saved = me.plans ?? []
          const plans = saved
          markSaved(saved)
          set({
            user: me.user,
            guest: false,
            plans,
            activeId: plans.find((p) => p.id === prefs.activeId)?.id ?? plans[0]?.id ?? null,
            theme: prefs.theme ?? get().theme,
            themeMode: prefs.themeMode ?? prefs.theme ?? get().themeMode,
            accentOn: prefs.accentOn ?? get().accentOn,
            accent: prefs.accent ?? get().accent,
            density: prefs.density ?? get().density,
            weekStart: prefs.weekStart ?? get().weekStart,
            onboarded: prefs.onboarded ?? (saved.length > 0 ? true : get().onboarded),
            widgets: (prefs.widgets as WidgetId[] | undefined) ?? DEFAULT_WIDGETS,
            sizes: (prefs.sizes as Record<WidgetId, 1 | 2> | undefined) ?? DEFAULT_SIZES,
            ready: true,
          })
          get().setAppearance({})
        } catch {
          set({ ready: true })
        }
      },
      authenticate: async (mode, f) => {
        if (mode === 'signup') await api.signup({ name: f.name ?? '', email: f.email, password: f.password })
        else await api.login({ email: f.email, password: f.password })
        set({ ready: false })
        await get().bootstrap()
      },
      signOut: async () => {
        try {
          await api.logout()
        } catch {
          /* offline logout still clears local state */
        }
        markSaved([])
        set({ user: null, guest: false, plans: [], activeId: null, sync: 'idle', onboarded: false })
      },
      theme: 'dark',
      plans: [],
      activeId: null,
      widgets: DEFAULT_WIDGETS,
      sizes: DEFAULT_SIZES,
      toasts: [],
      paletteOpen: false,

      themeMode: 'dark',
      accentOn: false,
      accent: '#7ba8ff',
      density: 'comfortable',
      weekStart: 'mon',
      setAppearance: (p) => {
        set(p)
        set({ theme: paint(get()) })
      },
      setTheme: (theme) => get().setAppearance({ themeMode: theme }),
      toggleTheme: () => get().setAppearance({ themeMode: get().theme === 'dark' ? 'light' : 'dark' }),
      setPalette: (paletteOpen) => set({ paletteOpen }),
      toast: (text, tone = 'info', action) => {
        const id = toastId++
        set((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, tone, action }] }))
        setTimeout(() => get().dismissToast(id), action ? 7000 : 3600)
      },
      undoStack: [],
      snap: (planId, label) => {
        const p = get().plans.find((x) => x.id === planId)
        if (!p) return
        set((s) => ({ undoStack: [...s.undoStack.slice(-9), { planId, label, snapshot: structuredClone(p) }] }))
      },
      undo: () => {
        const entry = get().undoStack[get().undoStack.length - 1]
        if (!entry) return
        set((s) => ({
          undoStack: s.undoStack.slice(0, -1),
          plans: s.plans.some((p) => p.id === entry.planId) ? s.plans.map((p) => (p.id === entry.planId ? entry.snapshot : p)) : [entry.snapshot, ...s.plans],
        }))
        get().toast(`Undone: ${entry.label}`)
      },
      focus: null,
      startFocus: (planId, sid) => {
        const p = get().plans.find((x) => x.id === planId)
        const sess = p?.sessions.find((x) => x.id === sid)
        if (!sess) return
        set({ focus: { planId, sid, total: sess.minutes * 60_000, endsAt: Date.now() + sess.minutes * 60_000, pausedLeft: null } })
      },
      pauseFocus: () => {
        const f = get().focus
        if (f && f.pausedLeft === null) set({ focus: { ...f, pausedLeft: Math.max(0, f.endsAt - Date.now()) } })
      },
      resumeFocus: () => {
        const f = get().focus
        if (f && f.pausedLeft !== null) set({ focus: { ...f, endsAt: Date.now() + f.pausedLeft, pausedLeft: null } })
      },
      stopFocus: () => set({ focus: null }),
      dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
      setWidgets: (widgets) => set({ widgets }),
      toggleSize: (w) => set((s) => ({ sizes: { ...s.sizes, [w]: s.sizes[w] === 1 ? 2 : 1 } })),
      resetWidgets: () => set({ widgets: DEFAULT_WIDGETS, sizes: DEFAULT_SIZES }),

      // the three sample students are opt in: nothing is loaded for a new account
      onboarded: false,
      setOnboarded: (onboarded) => set({ onboarded }),
      addSamples: () => {
        const mine = get().plans.filter((p) => !p.sample)
        const samples = profilePlans()
        set({ plans: [...mine, ...samples], activeId: samples[0].id, onboarded: true })
      },
      removeSamples: () => {
        const plans = get().plans.filter((p) => !p.sample)
        const active = get().plans.find((p) => p.id === get().activeId)
        set({ plans, activeId: active && !active.sample ? active.id : (plans[0]?.id ?? null) })
      },
      setActive: (activeId) => set({ activeId }),
      addPlan: (p) => set((s) => ({ plans: [p, ...s.plans], activeId: p.id, onboarded: true })),
      deletePlan: (id) =>
        set((s) => {
          const plans = s.plans.filter((p) => p.id !== id)
          return { plans, activeId: s.activeId === id ? (plans[0]?.id ?? null) : s.activeId }
        }),
      patch: (id, fn, dirty = true) =>
        set((s) => ({
          plans: s.plans.map((p) => {
            if (p.id !== id) return p
            const next = structuredClone(p)
            fn(next)
            if (dirty) next.dirty = true
            return next
          }),
        })),

      regenerate: (id) => {
        const p = get().plans.find((x) => x.id === id)
        if (!p) return { moved: 0, missed: 0 }
        get().snap(id, 'regenerate plan')
        const missed = p.sessions.filter((s) => s.date < p.today && !s.done).length
        const before = new Set(p.sessions.filter((s) => s.date >= p.today && !s.done && !s.locked).map((s) => `${s.date}|${s.topicId}|${s.kind}|${s.minutes}`))
        let moved = 0
        get().patch(
          id,
          (pl) => {
            // sessions in the past that were never done are dropped
            pl.sessions = pl.sessions.filter((s) => s.date >= pl.today || s.done)
            // pinned sessions that no longer fit the stated hours are released so the plan stays valid
            const dates = new Set(pl.sessions.filter((s) => s.date >= pl.today).map((s) => s.date))
            for (const d of dates) {
              let used = pl.sessions.filter((s) => s.date === d).reduce((a, s) => a + s.minutes, 0)
              const cap = capacityMin(pl, d)
              const pinned = pl.sessions.filter((s) => s.date === d && s.locked && !s.done).sort((a, b) => b.minutes - a.minutes)
              for (const s of pinned) {
                if (used <= cap) break
                used -= s.minutes
                pl.sessions = pl.sessions.filter((x) => x.id !== s.id)
              }
            }
            pl.sessions = generate(pl)
            pl.dirty = false
            pl.generatedAt = Date.now()
            moved = pl.sessions.filter((s) => s.date >= pl.today && !s.done && !s.locked && !before.has(`${s.date}|${s.topicId}|${s.kind}|${s.minutes}`)).length
          },
          false,
        )
        return { moved, missed }
      },

      toggleDone: (id, sid) =>
        get().patch(
          id,
          (p) => {
            const s = p.sessions.find((x) => x.id === sid)
            if (!s) return
            s.done = !s.done
            const t = p.topics.find((x) => x.id === s.topicId)
            if (t) t.credit = Math.max(0, t.credit + (s.done ? s.minutes : -s.minutes))
          },
          false,
        ),
      toggleLock: (id, sid) =>
        get().patch(
          id,
          (p) => {
            const s = p.sessions.find((x) => x.id === sid)
            if (s) s.locked = !s.locked
          },
          false,
        ),
      removeSession: (id, sid) => {
        get().snap(id, 'remove session')
        get().patch(
          id,
          (p) => {
            const s = p.sessions.find((x) => x.id === sid)
            if (!s) return
            const t = p.topics.find((x) => x.id === s.topicId)
            if (t && s.done) t.credit = Math.max(0, t.credit - s.minutes)
            p.sessions = p.sessions.filter((x) => x.id !== sid)
          },
          false,
        )
      },

      moveSession: (id, sid, date) => {
        const p = get().plans.find((x) => x.id === id)
        const s = p?.sessions.find((x) => x.id === sid)
        if (!p || !s) return { ok: false, reason: 'Session not found' }
        if (s.date === date) return { ok: true }
        const days = studyDays(p)
        if (!days.includes(date)) return { ok: false, reason: 'That day is outside your study window' }
        const cap = capacityMin(p, date)
        const used = usedOn(p, date)
        if (cap === 0) return { ok: false, reason: `You have no study time set on ${fmtDay(date)}.` }
        if (used + s.minutes > cap) {
          const need = used + s.minutes - cap
          return { ok: false, reason: `${fmtDay(date)} is full. It needs ${need} more minutes than you have.` }
        }
        get().snap(id, 'move session')
        get().patch(
          id,
          (pl) => {
            const x = pl.sessions.find((q) => q.id === sid)!
            x.date = date
            x.locked = true
            x.manual = true
          },
          false,
        )
        return { ok: true }
      },

      addFromDeferred: (id, topicId, date) => {
        const p = get().plans.find((x) => x.id === id)
        if (!p) return { ok: false }
        const days = studyDays(p)
        if (!days.includes(date)) return { ok: false, reason: 'That day is outside your study window' }
        const minutes = 45
        if (usedOn(p, date) + minutes > capacityMin(p, date)) {
          return { ok: false, reason: `${fmtDay(date)} does not have 45 free minutes.` }
        }
        get().patch(
          id,
          (pl) => {
            pl.sessions.push({ id: uid(), date, topicId, kind: 'learn', minutes, done: false, locked: true, manual: true })
          },
          false,
        )
        return { ok: true }
      },

      setWeekly: (id, day, hours) =>
        get().patch(id, (p) => {
          p.weekly[day] = Math.min(16, Math.max(0, hours))
        }),
      setOverride: (id, date, hours) =>
        get().patch(id, (p) => {
          if (hours === null) delete p.overrides[date]
          else p.overrides[date] = Math.min(16, Math.max(0, hours))
        }),
      updateSession: (id, sid, patch) => {
        const p = get().plans.find((x) => x.id === id)
        const s = p?.sessions.find((x) => x.id === sid)
        if (!p || !s) return { ok: false, reason: 'Session not found' }
        const date = patch.date ?? s.date
        const minutes = patch.minutes ?? s.minutes
        if (!validMinutes(minutes)) return { ok: false, reason: 'Sessions must be a multiple of 15 minutes, up to 8 hours.' }
        if (!studyDays(p).includes(date)) return { ok: false, reason: 'That day is outside your study window' }
        const cap = capacityMin(p, date)
        if (usedOn(p, date, sid) + minutes > cap) {
          return { ok: false, reason: cap === 0 ? `You have no study time set on ${fmtDay(date)}.` : `${fmtDay(date)} would go over your ${cap} minute limit.` }
        }
        get().patch(
          id,
          (pl) => {
            const x = pl.sessions.find((q) => q.id === sid)!
            Object.assign(x, { date, minutes })
            if (patch.kind) x.kind = patch.kind
            if (patch.topicId !== undefined) x.topicId = patch.kind === 'mock' ? null : patch.topicId
            x.locked = true
            x.manual = true
          },
          false,
        )
        return { ok: true }
      },
      addSession: (id, s) => {
        const p = get().plans.find((x) => x.id === id)
        if (!p) return { ok: false }
        if (!validMinutes(s.minutes)) return { ok: false, reason: 'Sessions must be a multiple of 15 minutes, up to 8 hours.' }
        if (!studyDays(p).includes(s.date)) return { ok: false, reason: 'That day is outside your study window' }
        const cap = capacityMin(p, s.date)
        if (usedOn(p, s.date) + s.minutes > cap) {
          return { ok: false, reason: cap === 0 ? `You have no study time set on ${fmtDay(s.date)}.` : `${fmtDay(s.date)} does not have ${s.minutes} free minutes.` }
        }
        get().patch(
          id,
          (pl) => {
            pl.sessions.push({ id: uid(), date: s.date, topicId: s.kind === 'mock' ? null : s.topicId, kind: s.kind, minutes: s.minutes, done: false, locked: true, manual: true })
          },
          false,
        )
        return { ok: true }
      },
      setKind: (id, kind, style) =>
        get().patch(
          id,
          (p) => {
            p.kinds = { ...(p.kinds ?? {}) }
            if (style === null) delete p.kinds[kind]
            else p.kinds[kind] = { ...(p.kinds[kind] ?? {}), ...style }
          },
          false,
        ),
      setPrefs: (id, prefs) =>
        get().patch(id, (p) => {
          p.prefs = { ...(p.prefs ?? {}), ...prefs }
        }),
      addEvent: (id, e) =>
        get().patch(id, (p) => {
          p.events = [...(p.events ?? []), { ...e, id: uid() }]
        }),
      updateEvent: (id, eid, patch) =>
        get().patch(id, (p) => {
          p.events = (p.events ?? []).map((x) => (x.id === eid ? { ...x, ...patch } : x))
        }),
      removeEvent: (id, eid) =>
        get().patch(id, (p) => {
          p.events = (p.events ?? []).filter((x) => x.id !== eid)
        }),
      setCustomKinds: (id, kinds) =>
        get().patch(id, (p) => {
          p.customKinds = kinds
        }),
      duplicatePlan: (id) => {
        const p = get().plans.find((x) => x.id === id)
        if (!p) return
        const copy: Plan = { ...structuredClone(p), id: uid(), name: `${p.name} copy`, sample: false }
        set((s) => ({ plans: [copy, ...s.plans], activeId: copy.id }))
      },
      toggleWidget: (w) =>
        set((s) => ({ widgets: s.widgets.includes(w) ? s.widgets.filter((x) => x !== w) : [...s.widgets, w] })),
      setMastery: (id, topicId, v) =>
        get().patch(id, (p) => {
          const t = p.topics.find((x) => x.id === topicId)
          if (t) {
            t.mastery = v
            t.credit = 0
          }
        }),
      setImportance: (id, topicId, v) =>
        get().patch(id, (p) => {
          const t = p.topics.find((x) => x.id === topicId)
          if (t) t.importance = v
        }),
      setToday: (id, date) =>
        get().patch(id, (p) => {
          p.today = date > p.examDate ? p.examDate : date < p.start ? p.start : date
        }),
    }),
    {
      name: 'cadence-v1',
      version: 3,
      migrate: (persisted: unknown) => {
        const st = persisted as { widgets?: WidgetId[]; sizes?: Record<string, 1 | 2> }
        if (st?.widgets && !st.widgets.includes('checkin')) st.widgets = [...st.widgets, 'checkin']
        if (st?.sizes && !st.sizes.checkin) st.sizes = { ...st.sizes, checkin: 1 }
        if (st?.widgets && !st.widgets.includes('goals')) st.widgets = [...st.widgets, 'goals']
        if (st?.sizes && !st.sizes.goals) st.sizes = { ...st.sizes, goals: 1 }
        return st as never
      },
      partialize: (s) => ({ onboarded: s.onboarded, theme: s.theme, themeMode: s.themeMode, accentOn: s.accentOn, accent: s.accent, density: s.density, weekStart: s.weekStart, guest: s.guest, plans: s.user ? [] : s.plans, activeId: s.user ? null : s.activeId, widgets: s.widgets, sizes: s.sizes }),
      onRehydrateStorage: () => (s) => {
        if (s) queueMicrotask(() => useStore.getState().setAppearance({}))
      },
    },
  ),
)

export function useActivePlan(): Plan | null {
  return useStore((s) => s.plans.find((p) => p.id === s.activeId) ?? s.plans[0] ?? null)
}

/** Name of a session type for the active plan, honouring the student's own wording. */
export function useKindLabel(): (k: string) => string {
  const plan = useActivePlan()
  return (k) => labelOf(plan, k)
}

export const newTopic = (name: string): Topic => ({
  id: uid(),
  name,
  importance: 3,
  mastery: 3,
  prereqs: [],
  credit: 0,
  tasks: [
    `Solve five past-paper style questions on ${name}`,
    `Explain ${name} aloud for five minutes without notes, then check the gaps`,
    `Write a one page summary of ${name} from memory`,
  ],
})

export { addDays }
export type { Session }
