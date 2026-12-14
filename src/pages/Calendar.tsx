import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CaretDown, CaretLeft, CaretRight, FlagCheckered, Plus } from '@phosphor-icons/react'
import { addDays, dayNum, dowCol, dowLabels, fmtDay, iso, parse, range, weekStart } from '../engine/dates'
import { capacityMin, sessionsOn } from '../engine/scheduler'
import type { Plan } from '../engine/types'
import { allKinds, labelOf } from '../lib/kinds'
import { heatBg } from '../lib/appearance'
import { Select, Switch } from '../components/controls'
import DayPanel from '../components/DayDrawer'
import { Drawer, Segmented } from '../components/ui'
import { useActivePlan, useStore } from '../store'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const first = (s: string) => s.slice(0, 8) + '01'
const shiftMonth = (cursor: string, n: number) => {
  const d = parse(cursor)
  return iso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)))
}

interface Item {
  key: string
  label: string
  kind: 'exam' | 'event' | 'session'
  color?: string
  cls?: string
  done?: boolean
  title: string
}

/** A full calendar: any month, a year at a glance, your events and exams as well as your sessions. */
export default function CalendarPage() {
  const plan = useActivePlan()!
  const plans = useStore((s) => s.plans)
  const nav = useNavigate()
  const [view, setView] = useState<'month' | 'year'>('month')
  const [cursor, setCursor] = useState(() => first(plan.today))
  const [dayOpen, setDayOpen] = useState<string | null>(null)
  const [picker, setPicker] = useState(false)
  const [showSessions, setShowSessions] = useState(true)
  const [showEvents, setShowEvents] = useState(true)
  const year = parse(cursor).getUTCFullYear()
  const month = parse(cursor).getUTCMonth()
  const kinds = allKinds(plan)

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable || dayOpen) return
      const step = view === 'month' ? 1 : 12
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') setCursor((c) => shiftMonth(c, -step))
      if (e.key === 'ArrowRight' || e.key === 'PageDown') setCursor((c) => shiftMonth(c, step))
      if (e.key === 't') setCursor(first(plan.today))
      if (e.key === 'm') setView((v) => (v === 'month' ? 'year' : 'month'))
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [view, dayOpen, plan.today])

  const itemsFor = useMemo(() => {
    const exams = new Map<string, string[]>()
    for (const p of plans) exams.set(p.examDate, [...(exams.get(p.examDate) ?? []), p.name])
    return (d: string): Item[] => {
      const out: Item[] = []
      for (const name of exams.get(d) ?? []) out.push({ key: `x${name}`, kind: 'exam', label: `${name} exam`, title: `Exam: ${name}` })
      if (showEvents) {
        for (const e of plan.events ?? []) {
          if (d >= e.date && d <= addDays(e.date, Math.max(1, e.days) - 1)) out.push({ key: e.id, kind: 'event', label: e.title, color: e.color, title: e.title })
        }
      }
      if (showSessions) {
        for (const s of sessionsOn(plan, d)) {
          const topic = plan.topics.find((t) => t.id === s.topicId)?.name ?? 'Mock test'
          out.push({ key: s.id, kind: 'session', label: topic, cls: `k-${s.kind} kbg`, done: s.done, title: `${labelOf(plan, s.kind)}: ${topic}` })
        }
      }
      return out
    }
  }, [plan, plans, showEvents, showSessions])

  const years = Array.from({ length: 15 }, (_, i) => year - 7 + i)
  const title = view === 'month' ? `${MONTHS[month]} ${year}` : String(year)

  return (
    <div className="mx-auto max-w-[1400px]">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="headline text-[34px] md:text-[44px]">Calendar</h1>
          <p className="mt-2 max-w-[62ch] text-[15px] text-fg2">Every month, with your study sessions, events and exams together. Click a day to change its hours, add a session or add an event.</p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-[13px] text-fg2">Sessions <Switch label="Show study sessions" checked={showSessions} onChange={setShowSessions} /></label>
          <label className="flex items-center gap-2 text-[13px] text-fg2">Events <Switch label="Show events" checked={showEvents} onChange={setShowEvents} /></label>
        </div>
      </div>

      <div className="relative mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <button className="icon-btn" onClick={() => setCursor(shiftMonth(cursor, view === 'month' ? -1 : -12))} aria-label={view === 'month' ? 'Previous month' : 'Previous year'}><CaretLeft size={18} /></button>
          <button className="btn btn-ghost" onClick={() => setPicker((v) => !v)} aria-expanded={picker} aria-haspopup="dialog" style={{ fontSize: 17, fontWeight: 500 }}>
            {title}<CaretDown size={14} />
          </button>
          <button className="icon-btn" onClick={() => setCursor(shiftMonth(cursor, view === 'month' ? 1 : 12))} aria-label={view === 'month' ? 'Next month' : 'Next year'}><CaretRight size={18} /></button>
          <button className="btn btn-sm ml-1" onClick={() => setCursor(first(plan.today))}>Today</button>
        </div>
        <div className="flex items-center gap-3">
          <Segmented id="cal-view" value={view} onChange={setView} options={[{ value: 'month', label: 'Month' }, { value: 'year', label: 'Year' }]} />
          <button className="btn btn-primary btn-sm" onClick={() => setDayOpen(plan.today)}><Plus size={15} />New</button>
        </div>
        {picker && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setPicker(false)} />
            <div className="card absolute left-0 top-full z-40 mt-2 flex w-[min(340px,92vw)] flex-col gap-3 p-4" role="dialog" aria-label="Jump to a month">
              <Select label="Month" value={month} onChange={(v) => setCursor(iso(new Date(Date.UTC(year, Number(v), 1))))} options={MONTHS.map((m, i) => ({ value: i, label: m }))} />
              <Select label="Year" value={year} onChange={(v) => setCursor(iso(new Date(Date.UTC(Number(v), month, 1))))} options={years.map((y) => ({ value: y, label: String(y) }))} />
              <button className="btn btn-sm" onClick={() => { setCursor(first(plan.today)); setPicker(false) }}>Go to today</button>
            </div>
          </>
        )}
      </div>

      {view === 'month' ? (
        <MonthGrid plan={plan} cursor={cursor} items={itemsFor} onDay={setDayOpen} />
      ) : (
        <YearGrid plan={plan} year={year} items={itemsFor} onDay={setDayOpen} onMonth={(m) => { setCursor(iso(new Date(Date.UTC(year, m, 1)))); setView('month') }} />
      )}

      <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2">
        {kinds.map((k) => (
          <span key={k.id} className={`k-${k.id} inline-flex items-center gap-1.5 text-[12px] text-fg2`}><span className="kbar h-2 w-2 rounded-[3px]" />{k.label}</span>
        ))}
        <span className="inline-flex items-center gap-1.5 text-[12px] text-fg2"><FlagCheckered size={12} weight="fill" style={{ color: 'var(--mock)' }} />Exam</span>
        <span className="inline-flex items-center gap-1.5 text-[12px] text-fg2"><span className="h-2 w-2 rounded-[3px] bg-fg3" />Event</span>
      </div>

      <Drawer open={!!dayOpen} onClose={() => setDayOpen(null)} title={dayOpen ? fmtDay(dayOpen) : ''}>
        {dayOpen && (
          <>
            <DayPanel key={dayOpen} plan={plan} date={dayOpen} />
            <button className="btn btn-ghost btn-sm mt-6" onClick={() => nav(`/app/planner?d=${dayOpen}`)}>Open this week in the Planner</button>
          </>
        )}
      </Drawer>
    </div>
  )
}

function MonthGrid({ plan, cursor, items, onDay }: { plan: Plan; cursor: string; items: (d: string) => Item[]; onDay: (d: string) => void }) {
  const gridStart = weekStart(cursor)
  const days = range(gridStart, addDays(gridStart, 41))
  const m = parse(cursor).getUTCMonth()
  const labels = dowLabels()
  const rows = Math.ceil((dowCol(cursor) + new Date(Date.UTC(parse(cursor).getUTCFullYear(), m + 1, 0)).getUTCDate()) / 7)
  const shown = days.slice(0, rows * 7)
  return (
    <div className="card-flat p-2 sm:p-4" role="grid" aria-label="Month">
      <div className="grid grid-cols-7 gap-1 pb-2 sm:gap-1.5">
        {labels.map((d) => <span key={d} className="px-1.5 text-[11.5px] text-fg3">{d}</span>)}
      </div>
      <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
        {shown.map((d) => {
          const inMonth = parse(d).getUTCMonth() === m
          const list = items(d)
          const isToday = d === plan.today
          const last = addDays(plan.examDate, -1)
          const cap = d >= plan.start && d <= last ? capacityMin(plan, d) : 0
          return (
            <button
              key={d}
              role="gridcell"
              onClick={() => onDay(d)}
              aria-label={`${fmtDay(d)}, ${list.length} item${list.length === 1 ? '' : 's'}${isToday ? ', today' : ''}`}
              className="flex min-h-[64px] min-w-0 flex-col gap-1 rounded-xl border p-1.5 text-left transition-colors hover:bg-surface2 sm:min-h-[112px] sm:p-2"
              style={{ background: inMonth ? 'var(--surface)' : 'transparent', borderColor: isToday ? 'var(--fg)' : 'var(--line)', opacity: inMonth ? 1 : 0.5 }}
            >
              <span className="flex items-center justify-between">
                <span className="num grid h-6 min-w-6 place-items-center rounded-full px-1 text-[12.5px]" style={isToday ? { background: 'var(--tint)', color: 'var(--on-tint)', fontWeight: 600 } : undefined}>{dayNum(d)}</span>
                {cap > 0 && inMonth && <span className="hidden h-1 w-6 overflow-hidden rounded-full bg-surface3 sm:block"><span className="block h-full bg-fg2" style={{ width: '100%' }} /></span>}
              </span>
              <span className="hidden min-w-0 flex-col gap-1 sm:flex">
                {list.slice(0, 3).map((it) => <Chip key={it.key} it={it} />)}
                {list.length > 3 && <span className="px-1 text-[10.5px] text-fg3">+{list.length - 3} more</span>}
              </span>
              <span className="flex flex-wrap gap-0.5 sm:hidden">
                {list.slice(0, 6).map((it) => (
                  <span key={it.key} className={`h-1.5 w-1.5 rounded-full ${it.kind === 'session' ? it.cls?.split(' ')[0] + ' kbar' : ''}`} style={it.kind === 'event' ? { background: it.color } : it.kind === 'exam' ? { background: 'var(--mock)' } : undefined} />
                ))}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

function Chip({ it }: { it: Item }) {
  if (it.kind === 'exam') {
    return <span className="k-mock kbg flex min-w-0 items-center gap-1 truncate rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold leading-tight" title={it.title}><FlagCheckered size={10} weight="fill" className="shrink-0" /><span className="truncate">{it.label}</span></span>
  }
  if (it.kind === 'event') {
    return <span className="block truncate rounded-md px-1.5 py-0.5 text-[10.5px] font-medium leading-tight" title={it.title} style={{ background: `color-mix(in oklab, ${it.color} 20%, var(--surface))`, borderLeft: `3px solid ${it.color}` }}>{it.label}</span>
  }
  return <span className={`${it.cls} block truncate rounded-md px-1.5 py-0.5 text-[10.5px] font-medium leading-tight`} title={it.title} style={{ opacity: it.done ? 0.5 : 1 }}>{it.label}</span>
}

function YearGrid({ plan, year, items, onDay, onMonth }: { plan: Plan; year: number; items: (d: string) => Item[]; onDay: (d: string) => void; onMonth: (m: number) => void }) {
  const labels = dowLabels()
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
      {MONTHS.map((name, m) => {
        const start = iso(new Date(Date.UTC(year, m, 1)))
        const count = new Date(Date.UTC(year, m + 1, 0)).getUTCDate()
        const days = range(start, addDays(start, count - 1))
        return (
          <section key={name} className="card-flat p-4" aria-label={`${name} ${year}`}>
            <button className="mb-3 border-0 bg-transparent p-0 text-[15px] font-medium hover:underline" onClick={() => onMonth(m)}>{name}</button>
            <div className="grid grid-cols-7 gap-1">
              {labels.map((d) => <span key={d} className="text-center text-[10px] text-fg3">{d.slice(0, 1)}</span>)}
              {Array.from({ length: dowCol(start) }, (_, i) => <span key={`b${i}`} />)}
              {days.map((d) => {
                const list = items(d)
                const sessions = list.filter((i) => i.kind === 'session').length
                const exam = list.some((i) => i.kind === 'exam')
                const ev = list.find((i) => i.kind === 'event')
                const isToday = d === plan.today
                return (
                  <button
                    key={d}
                    onClick={() => onDay(d)}
                    aria-label={`${fmtDay(d)}, ${list.length} item${list.length === 1 ? '' : 's'}`}
                    title={list.map((i) => i.title).join('\n') || fmtDay(d)}
                    className="num grid aspect-square place-items-center rounded-md border-0 text-[10.5px]"
                    style={{
                      background: exam ? 'var(--mock)' : sessions ? heatBg(Math.min(1, 0.2 + sessions * 0.2)) : 'var(--surface-2)',
                      color: exam ? 'var(--on-fg)' : 'var(--fg-2)',
                      outline: isToday ? '1.5px solid var(--fg)' : ev ? `1.5px solid ${ev.color}` : 'none',
                      outlineOffset: 1,
                    }}
                  >
                    {dayNum(d)}
                  </button>
                )
              })}
            </div>
          </section>
        )
      })}
    </div>
  )
}
