import type { Plan } from '../engine/types'
import { api } from './api'
import { useStore } from '../store'

// Keeps the signed in user's plans and preferences saved to the database.
const saved = new Map<string, Plan>()
let lastPrefs = ''
let timer: ReturnType<typeof setTimeout> | undefined

export function markSaved(plans: Plan[]) {
  saved.clear()
  plans.forEach((p) => saved.set(p.id, p))
  lastPrefs = ''
}

async function flush() {
  const s = useStore.getState()
  if (!s.user) return
  const jobs: Promise<unknown>[] = []
  const ids = new Set(s.plans.map((p) => p.id))
  for (const p of s.plans) {
    if (saved.get(p.id) !== p) {
      saved.set(p.id, p)
      jobs.push(api.savePlan(p))
    }
  }
  for (const id of [...saved.keys()]) {
    if (!ids.has(id)) {
      saved.delete(id)
      jobs.push(api.deletePlan(id))
    }
  }
  const prefs = JSON.stringify({ onboarded: s.onboarded, theme: s.theme, themeMode: s.themeMode, accentOn: s.accentOn, accent: s.accent, density: s.density, weekStart: s.weekStart, widgets: s.widgets, sizes: s.sizes, activeId: s.activeId })
  if (prefs !== lastPrefs) {
    lastPrefs = prefs
    jobs.push(api.savePrefs(JSON.parse(prefs)))
  }
  if (!jobs.length) return
  s.setSync('saving')
  try {
    await Promise.all(jobs)
    useStore.getState().setSync('saved')
  } catch (err) {
    saved.clear()
    lastPrefs = ''
    const st = useStore.getState()
    st.setSync('error')
    if ((err as { status?: number }).status === 401) {
      st.toast('Your session expired. Log in again to keep saving.', 'error')
      useStore.setState({ user: null })
    } else {
      clearTimeout(timer)
      timer = setTimeout(flush, 5000)
    }
  }
}

let started = false
export function startSync() {
  if (started) return
  started = true
  useStore.subscribe((s, prev) => {
    if (!s.user || !s.ready) return
    if (s.plans === prev.plans && s.onboarded === prev.onboarded && s.theme === prev.theme && s.themeMode === prev.themeMode && s.accentOn === prev.accentOn && s.accent === prev.accent && s.density === prev.density && s.weekStart === prev.weekStart && s.widgets === prev.widgets && s.sizes === prev.sizes && s.activeId === prev.activeId) return
    clearTimeout(timer)
    timer = setTimeout(flush, 600)
  })
  window.addEventListener('beforeunload', () => {
    if (useStore.getState().user) void flush()
  })
}
