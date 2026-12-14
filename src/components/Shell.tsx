import { useEffect, useMemo, useState } from 'react'
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArrowsClockwise,
  CalendarBlank,
  CaretDown,
  CaretLeft,
  CaretRight,
  Command,
  Compass,
  CalendarDots,
  GearSix,
  Kanban,
  Lightbulb,
  ListChecks,
  MagnifyingGlass,
  Moon,
  Plus,
  SidebarSimple,
  SignOut,
  SquaresFour,
  Sun,
  Check,
} from '@phosphor-icons/react'
import { addDays, fmtDay } from '../engine/dates'
import { computeAllocation } from '../engine/scheduler'
import { useActivePlan, useStore } from '../store'
import { kindCss, kindVars } from '../lib/kinds'
import Focus from './Focus'
import { Drawer, Logo, Toasts, spring } from './ui'

const NAV = [
  { to: '/app', end: true, label: 'Dashboard', icon: SquaresFour },
  { to: '/app/planner', label: 'Planner', icon: CalendarBlank },
  { to: '/app/calendar', label: 'Calendar', icon: CalendarDots },
  { to: '/app/board', label: 'Board', icon: Kanban },
  { to: '/app/topics', label: 'Topics', icon: ListChecks },
  { to: '/app/insights', label: 'Insights', icon: Lightbulb },
  { to: '/app/settings', label: 'Settings', icon: GearSix },
]

export default function Shell() {
  const plan = useActivePlan()
  const { plans, setActive, theme, toggleTheme, addSamples, removeSamples, onboarded, regenerate, toast, setToday, setPalette, user, signOut, sync } = useStore()
  const nav = useNavigate()
  const [collapsed, setCollapsed] = useState(false)
  const [menu, setMenu] = useState(false)
  const [help, setHelp] = useState(false)

  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [pathname])

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPalette(true)
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [setPalette])

  // single key shortcuts: ? for help, g then a letter to jump to a page
  useEffect(() => {
    let armed = 0
    const go: Record<string, string> = { d: '/app', p: '/app/planner', b: '/app/board', t: '/app/topics', i: '/app/insights', s: '/app/settings' }
    const h = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable) return
      if (e.key === '?') return setHelp((v) => !v)
      if (e.key === 'g') {
        armed = Date.now()
        return
      }
      if (armed && Date.now() - armed < 1200 && go[e.key]) {
        armed = 0
        nav(go[e.key])
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [nav])

  const alloc = useMemo(() => (plan ? computeAllocation(plan) : null), [plan])
  const missed = plan ? plan.sessions.filter((s) => s.date < plan.today && !s.done).length : 0
  if (!plan || !alloc) {
    if (plans.length === 0 && !onboarded) return <Navigate to="/setup" replace />
    if (plans.length === 0) {
      return (
        <div className="grid min-h-[100dvh] place-items-center px-5" style={kindVars(null, theme)}>
          <div className="card flex w-full max-w-[440px] flex-col items-center gap-4 p-10 text-center">
            <Logo size={40} />
            <h1 className="headline text-[30px]">No goal yet</h1>
            <p className="text-[14.5px] text-fg2">Set a goal and Cadence builds the plan, or look around with the three sample students first.</p>
            <div className="mt-2 flex flex-wrap justify-center gap-2">
              <button className="btn btn-primary" onClick={() => nav('/setup')}><Plus size={16} />Set a goal</button>
              <button className="btn" onClick={() => addSamples()}>Explore samples</button>
            </div>
          </div>
        </div>
      )
    }
    return <div className="grid min-h-[100dvh] place-items-center"><div className="skeleton h-10 w-40" /></div>
  }

  const needsRegen = plan.dirty || missed > 0
  const doRegen = () => {
    const r = regenerate(plan.id)
    toast(r.missed ? `Plan refreshed. ${r.missed} missed session${r.missed > 1 ? 's were' : ' was'} rescheduled.` : 'Plan refreshed from your latest ratings and hours.', 'ok', { label: 'Undo', run: useStore.getState().undo })
  }

  return (
    <div className="flex min-h-[100dvh]" style={kindVars(plan, theme)}>
      <aside
        className="sticky top-0 z-30 hidden h-[100dvh] shrink-0 flex-col border-r border-line bg-bg2 py-4 transition-[width] duration-300 md:flex"
        style={{ width: collapsed ? 72 : 252 }}
      >
        <div className="flex items-center justify-between px-4">
          <button className="flex items-center gap-2.5 border-0 bg-transparent p-0" onClick={() => nav('/')} aria-label="Cadence home">
            <Logo />
            {!collapsed && <span className="text-[17px] font-medium tracking-tight">Cadence</span>}
          </button>
          {!collapsed && (
            <button className="icon-btn" onClick={() => setCollapsed(true)} aria-label="Collapse sidebar">
              <SidebarSimple size={18} />
            </button>
          )}
        </div>

        <div className="relative mt-5 px-3">
          <button
            onClick={() => setMenu((v) => !v)}
            className="flex w-full items-center gap-3 rounded-2xl border border-line bg-surface p-2.5 text-left transition-colors hover:border-line2"
            aria-haspopup="listbox"
            aria-expanded={menu}
          >
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-surface3 text-[13px] font-medium">
              {plan.name.split(' ').map((w) => w[0]).slice(0, 2).join('')}
            </span>
            {!collapsed && (
              <>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13.5px] font-medium">{plan.name}</span>
                  <span className="block truncate text-[12px] text-fg3">{plan.subtitle}</span>
                </span>
                <CaretDown size={14} className="text-fg3" />
              </>
            )}
          </button>
          <AnimatePresence>
            {menu && (
              <motion.div
                initial={{ opacity: 0, y: -6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.14 }}
                className="absolute left-3 right-3 top-full z-30 mt-2 overflow-hidden rounded-2xl border border-line2 bg-surface p-1.5"
                style={{ minWidth: 232, boxShadow: '0 24px 60px -16px rgb(0 0 0 / .7)' }}
                role="listbox"
              >
                {[...plans].sort((x, y) => Number(!!x.sample) - Number(!!y.sample)).map((p, i, arr) => (
                  <div key={p.id}>
                  {p.sample && (i === 0 || !arr[i - 1].sample) && <p className="px-2.5 pb-1 pt-3 text-[11.5px] text-fg3">Sample students</p>}
                  <button
                    role="option"
                    aria-selected={p.id === plan.id}
                    onClick={() => {
                      setActive(p.id)
                      setMenu(false)
                    }}
                    className="flex w-full items-center gap-3 rounded-xl border-0 bg-transparent p-2.5 text-left hover:bg-surface2"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-medium">{p.name}</span>
                      <span className="block truncate text-[12px] text-fg3">{p.subtitle}</span>
                    </span>
                    {p.id === plan.id && <Check size={16} />}
                  </button>
                  </div>
                ))}
                <button
                  onClick={() => {
                    setMenu(false)
                    nav('/setup')
                  }}
                  className="mt-1 flex w-full items-center gap-2 rounded-xl border-0 bg-transparent p-2.5 text-[13.5px] text-fg2 hover:bg-surface2 hover:text-fg"
                >
                  <Plus size={16} /> New plan
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <nav className="mt-5 flex flex-1 flex-col gap-1 px-3" aria-label="Main">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              className="relative flex h-10 items-center gap-3 rounded-xl px-3 text-[14px] font-medium text-fg2 transition-colors hover:text-fg"
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <motion.span layoutId="navpill" className="absolute inset-0 rounded-xl bg-surface3" transition={spring} />
                  )}
                  <n.icon size={19} weight={isActive ? 'fill' : 'regular'} className="relative" style={{ color: isActive ? 'var(--fg)' : undefined }} />
                  {!collapsed && <span className="relative" style={{ color: isActive ? 'var(--fg)' : undefined }}>{n.label}</span>}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="space-y-1 px-3">
          <div className="mb-2 flex items-center gap-3 rounded-2xl border border-line bg-surface p-2.5">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-surface3 text-[12px] font-medium">{(user?.name ?? 'G').slice(0, 1).toUpperCase()}</span>
            {!collapsed && (
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium">{user?.name ?? 'Guest'}</span>
                <span className="block truncate text-[11.5px] text-fg3">
                  {user ? (sync === 'saving' ? 'Saving' : sync === 'error' ? 'Not saved, retrying' : 'Saved to your account') : 'Not saved to an account'}
                </span>
              </span>
            )}
            <button className="icon-btn" style={{ width: 30, height: 30 }} aria-label={user ? 'Log out' : 'Log in'} onClick={async () => { if (user) await signOut(); nav(user ? '/' : '/login') }}>
              <SignOut size={16} />
            </button>
          </div>
          <button className="btn-ghost btn w-full justify-start" onClick={() => setPalette(true)}>
            <MagnifyingGlass size={18} />
            {!collapsed && (
              <>
                <span className="flex-1 text-left">Search</span>
                <span className="chip num" style={{ height: 22 }}><Command size={11} />K</span>
              </>
            )}
          </button>
          <button className="btn-ghost btn w-full justify-start" onClick={toggleTheme} aria-label="Toggle theme">
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            {!collapsed && <span>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>}
          </button>
          {collapsed && (
            <button className="btn-ghost btn w-full" onClick={() => setCollapsed(false)} aria-label="Expand sidebar">
              <CaretRight size={18} />
            </button>
          )}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3 backdrop-blur-xl md:px-8" style={{ background: 'color-mix(in oklab, var(--bg) 82%, transparent)' }}>
          <div className="flex items-center gap-2 md:hidden">
            <Logo size={26} />
            <span className="font-medium">Cadence</span>
          </div>
          <div className="flex items-center gap-1 rounded-full border border-line bg-surface p-1">
            <button className="icon-btn" style={{ width: 30, height: 30 }} onClick={() => setToday(plan.id, addDays(plan.today, -1))} aria-label="Previous day" disabled={plan.today <= plan.start}>
              <CaretLeft size={15} />
            </button>
            <span className="num px-2 text-[13px]" title="Simulated today. Move it forward to see how the plan reacts.">Today {fmtDay(plan.today)}</span>
            <button className="icon-btn" style={{ width: 30, height: 30 }} onClick={() => setToday(plan.id, addDays(plan.today, 1))} aria-label="Next day" disabled={plan.today >= plan.examDate}>
              <CaretRight size={15} />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button className="icon-btn md:hidden" onClick={toggleTheme} aria-label="Toggle theme">
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <AnimatePresence>
              {needsRegen && (
                <motion.span initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="hidden text-[13px] text-fg2 sm:block">
                  {plan.dirty ? 'Your inputs changed.' : `${missed} missed session${missed > 1 ? 's' : ''}.`}
                </motion.span>
              )}
            </AnimatePresence>
            <button className={`btn btn-sm ${needsRegen ? 'btn-primary' : ''}`} onClick={doRegen}>
              <ArrowsClockwise size={15} /> Regenerate plan
            </button>
          </div>
        </header>
        <main className="flex-1 px-5 pb-24 pt-6 md:px-8">
          <Outlet key={plan.id} />
        </main>
        <nav className="fixed inset-x-3 bottom-3 z-30 flex items-center justify-around rounded-full border border-line2 bg-surface p-1.5 md:hidden" aria-label="Mobile">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} aria-label={n.label} className="grid h-11 w-11 place-items-center rounded-full text-fg2" style={({ isActive }) => ({ background: isActive ? 'var(--surface-3)' : 'transparent', color: isActive ? 'var(--fg)' : undefined })}>
              <n.icon size={20} />
            </NavLink>
          ))}
        </nav>
      </div>
      <style>{kindCss(plan, theme)}</style>
      <Palette />
      <Focus />
      <Shortcuts open={help} onClose={() => setHelp(false)} />
      <Toasts />
    </div>
  )
}

function Palette() {
  const { paletteOpen, setPalette, plans, setActive, toggleTheme, regenerate, toast, resetWidgets, addSamples, removeSamples } = useStore()
  const plan = useActivePlan()
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const [i, setI] = useState(0)

  const items = useMemo(() => {
    const go = (label: string, to: string, icon: typeof Compass) => ({ label, run: () => nav(to), icon })
    const base = [
      go('Go to Dashboard', '/app', SquaresFour),
      go('Go to Planner', '/app/planner', CalendarBlank),
      go('Go to Calendar', '/app/calendar', CalendarDots),
      go('Go to Board', '/app/board', Kanban),
      go('Go to Topics', '/app/topics', ListChecks),
      go('Go to Insights', '/app/insights', Lightbulb),
      go('Go to Settings', '/app/settings', GearSix),
      go('Create a new plan', '/setup', Plus),
      go('Back to landing page', '/', Compass),
      { label: 'Regenerate plan', run: () => plan && (regenerate(plan.id), toast('Plan refreshed', 'ok')), icon: ArrowsClockwise },
      { label: 'Toggle light and dark theme', run: toggleTheme, icon: Moon },
      { label: 'Reset dashboard layout', run: () => (resetWidgets(), toast('Dashboard layout reset')), icon: SquaresFour },
      { label: 'Add the sample students', run: () => (addSamples(), toast('Sample students added')), icon: ArrowsClockwise },
      ...(plans.some((p) => p.sample) ? [{ label: 'Remove the sample students', run: () => (removeSamples(), toast('Sample students removed')), icon: ArrowsClockwise }] : []),
      ...plans.map((p) => ({ label: `Switch to ${p.name}`, run: () => setActive(p.id), icon: Compass })),
    ]
    return base.filter((x) => x.label.toLowerCase().includes(q.toLowerCase()))
  }, [q, plans, plan, nav, regenerate, toast, toggleTheme, resetWidgets, addSamples, removeSamples, setActive])

  useEffect(() => {
    setI(0)
  }, [q, paletteOpen])
  useEffect(() => {
    if (!paletteOpen) setQ('')
  }, [paletteOpen])

  return (
    <AnimatePresence>
      {paletteOpen && (
        <motion.div className="fixed inset-0 z-[60] flex items-start justify-center px-4 pt-[14vh]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} style={{ background: 'rgb(0 0 0 / .5)', backdropFilter: 'blur(5px)' }} onClick={() => setPalette(false)}>
          <motion.div
            initial={{ y: -12, scale: 0.97 }}
            animate={{ y: 0, scale: 1 }}
            exit={{ y: -8, opacity: 0 }}
            transition={spring}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[560px] overflow-hidden rounded-[22px] border border-line2 bg-surface"
            style={{ boxShadow: '0 40px 100px -24px rgb(0 0 0 / .8)' }}
            role="dialog"
            aria-label="Command palette"
          >
            <div className="flex items-center gap-3 border-b border-line px-5">
              <MagnifyingGlass size={18} className="shrink-0 text-fg3" />
              <input
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search actions, pages and students"
                aria-label="Search"
                className="bare-focus h-14 min-w-0 flex-1 border-0 bg-transparent text-[15px] outline-none"
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') (e.preventDefault(), setI((v) => Math.min(items.length - 1, v + 1)))
                  if (e.key === 'ArrowUp') (e.preventDefault(), setI((v) => Math.max(0, v - 1)))
                  if (e.key === 'Escape') setPalette(false)
                  if (e.key === 'Enter' && items[i]) (items[i].run(), setPalette(false))
                }}
              />
            </div>
            <div className="scroll-thin max-h-[340px] overflow-y-auto p-2">
              {items.length === 0 && <p className="px-3 py-6 text-center text-[13.5px] text-fg3">Nothing matches that.</p>}
              {items.map((it, idx) => (
                <button
                  key={it.label}
                  onMouseEnter={() => setI(idx)}
                  onClick={() => (it.run(), setPalette(false))}
                  className="bare-focus flex w-full items-center gap-3 rounded-xl border-0 px-3 py-2.5 text-left text-[14px]"
                  style={{ background: idx === i ? 'var(--surface-3)' : 'transparent' }}
                >
                  <it.icon size={18} className="text-fg2" />
                  {it.label}
                </button>
              ))}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

const SHORTCUTS: [string, string][] = [
  ['Ctrl or Cmd + K', 'Open search and commands'],
  ['?', 'Show this list'],
  ['g then d', 'Go to Dashboard'],
  ['g then p', 'Go to Planner'],
  ['g then b', 'Go to Board'],
  ['g then t', 'Go to Topics'],
  ['g then i', 'Go to Insights'],
  ['g then s', 'Go to Settings'],
  ['Left and Right arrows', 'Previous and next week in the Planner'],
  ['t', 'Jump to this week in the Planner'],
  ['m', 'Switch Week and Calendar in the Planner'],
  ['Space', 'Pause or resume the focus timer'],
]

function Shortcuts({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Drawer open={open} onClose={onClose} title="Keyboard shortcuts">
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {SHORTCUTS.map(([k, d]) => (
          <li key={k} className="flex items-center justify-between gap-4 rounded-xl px-2 py-2.5 hover:bg-surface2">
            <span className="text-[14px] text-fg2">{d}</span>
            <kbd className="num rounded-lg border border-line2 bg-surface2 px-2 py-1 text-[12px] text-fg">{k}</kbd>
          </li>
        ))}
      </ul>
    </Drawer>
  )
}
