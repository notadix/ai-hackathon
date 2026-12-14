import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { motion } from 'motion/react'
import { ArrowsOutSimple, ArrowsInSimple, CheckCircle, Circle, DotsSixVertical, PaperPlaneTilt, ShieldCheck, ArrowCounterClockwise, SlidersHorizontal, Play, Flame, Warning } from '@phosphor-icons/react'
import { addDays, diffDays, dow, fmtDay, fmtHours, fmtLong, fmtMin, weekStart, DOW_SHORT, range } from '../engine/dates'
import { askCoach } from '../lib/assist'
import { practiceTask } from '../engine/explain'
import { capacityMin, sessionsOn } from '../engine/scheduler'
import { type Kind, type Plan } from '../engine/types'
import { Switch } from '../components/controls'
import { Dots, KindTag, Ring, Empty } from '../components/ui'
import { heatBg } from '../lib/appearance'
import { allKinds } from '../lib/kinds'
import { computeAllocation } from '../engine/scheduler'
import { applyCoach, statusColor, statusText, useDerived } from '../lib/derived'
import { DEFAULT_WIDGETS, useActivePlan, useKindLabel, useStore, type WidgetId } from '../store'

type Derived = ReturnType<typeof useDerived>

const TITLES: Record<WidgetId, string> = {
  countdown: 'Countdown',
  readiness: 'Readiness',
  week: 'This week',
  today: 'Today',
  priorities: 'Priorities',
  coach: 'Coach',
  audit: 'Availability check',
  heat: 'Study map',
  checkin: 'Check-in',
  goals: 'All goals',
}

export default function Dashboard() {
  const plan = useActivePlan()!
  const d = useDerived(plan)
  const { widgets, sizes, setWidgets, toggleSize, resetWidgets, toggleWidget, regenerate, toast, plans, removeSamples } = useStore()
  const nav = useNavigate()
  const missed = plan.sessions.filter((s) => s.date < plan.today && !s.done).length
  const [menu, setMenu] = useState(false)
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const onEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return
    const a = widgets.indexOf(e.active.id as WidgetId)
    const b = widgets.indexOf(e.over.id as WidgetId)
    setWidgets(arrayMove(widgets, a, b))
  }

  return (
    <div className="mx-auto max-w-[1400px]">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="headline text-[34px] md:text-[44px]">{plan.name}</h1>
          <p className="mt-2 max-w-[60ch] text-[15px] text-fg2">
            {d.alloc.status === 'done'
              ? 'The exam date has arrived.'
              : `${d.alloc.daysLeft} study days left and ${fmtHours(d.alloc.totalMin)} available. Drag any card to arrange your dashboard.`}
          </p>
        </div>
        <div className="relative flex items-center gap-1">
          <button className="btn btn-sm" onClick={() => setMenu((v) => !v)} aria-expanded={menu} aria-haspopup="dialog">
            <SlidersHorizontal size={15} /> Customise
          </button>
          <button className="btn btn-ghost btn-sm" onClick={resetWidgets}>
            <ArrowCounterClockwise size={15} /> Reset
          </button>
          {menu && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setMenu(false)} />
              <div className="card absolute right-0 top-full z-40 mt-2 w-[min(300px,86vw)] p-3" role="dialog" aria-label="Choose dashboard cards">
                <p className="px-2 pb-2 pt-1 text-[12.5px] text-fg3">Choose what appears. Drag cards to reorder.</p>
                {DEFAULT_WIDGETS.map((w) => (
                  <div key={w} className="flex items-center justify-between gap-3 rounded-xl px-2 py-2 hover:bg-surface2">
                    <span className="text-[14px]">{TITLES[w]}</span>
                    <Switch label={`Show ${TITLES[w]}`} checked={widgets.includes(w)} onChange={() => toggleWidget(w)} />
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </motion.div>

      {plans.every((p) => p.sample) && (
        <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line2 bg-surface px-5 py-4">
          <p className="text-[14px]">You are looking at sample students. Create your own goal to plan for something real.</p>
          <div className="flex gap-2">
            <button className="btn btn-primary btn-sm" onClick={() => nav('/setup')}>Create my goal</button>
            <button className="btn btn-ghost btn-sm" onClick={() => { removeSamples(); toast('Sample students removed') }}>Remove samples</button>
          </div>
        </motion.div>
      )}

      {missed > 0 && (
        <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-5 py-4" style={{ borderColor: 'color-mix(in oklab, var(--revise) 45%, transparent)', background: 'color-mix(in oklab, var(--revise) 8%, var(--surface))' }} role="status">
          <p className="flex items-center gap-3 text-[14px]"><Warning size={20} weight="fill" style={{ color: 'var(--revise)' }} />You missed {missed} session{missed > 1 ? 's' : ''}. Reschedule {missed > 1 ? 'them' : 'it'} around your hours.</p>
          <button className="btn btn-sm btn-primary" onClick={() => { regenerate(plan.id); toast('Missed sessions rescheduled', 'ok', { label: 'Undo', run: useStore.getState().undo }) }}>Reschedule</button>
        </motion.div>
      )}

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onEnd}>
        <SortableContext items={widgets} strategy={rectSortingStrategy}>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4" style={{ gridAutoFlow: 'dense' }}>
            {widgets.map((id) => (
              <Sortable key={id} id={id} span={sizes[id]} onSize={() => toggleSize(id)}>
                <Widget id={id} plan={plan} d={d} />
              </Sortable>
            ))}
          </div>
        </SortableContext>
      </DndContext>
    </div>
  )
}

function Sortable({ id, span, onSize, children }: { id: WidgetId; span: 1 | 2; onSize: () => void; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id })
  return (
    <div
      ref={setNodeRef}
      className={`group relative ${span === 2 ? 'md:col-span-2 xl:col-span-2' : ''}`}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        zIndex: isDragging ? 15 : 1,
        opacity: isDragging ? 0.92 : 1,
      }}
    >
      <div className="card flex h-full min-h-[236px] flex-col p-5" style={isDragging ? { borderColor: 'var(--line-2)', boxShadow: '0 30px 60px -20px rgb(0 0 0 / .7)' } : undefined}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[13px] font-medium text-fg2">{TITLES[id]}</h2>
          <div className="flex items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 max-md:opacity-100">
            <button className="icon-btn" style={{ width: 28, height: 28 }} onClick={onSize} aria-label={span === 1 ? `Widen ${TITLES[id]}` : `Narrow ${TITLES[id]}`}>
              {span === 1 ? <ArrowsOutSimple size={14} /> : <ArrowsInSimple size={14} />}
            </button>
            <button className="icon-btn touch-none" style={{ width: 28, height: 28, cursor: 'grab' }} aria-label={`Drag ${TITLES[id]}`} {...attributes} {...listeners}>
              <DotsSixVertical size={16} weight="bold" />
            </button>
          </div>
        </div>
        <div className="flex-1">{children}</div>
      </div>
    </div>
  )
}

function Widget({ id, plan, d }: { id: WidgetId; plan: Plan; d: Derived }) {
  switch (id) {
    case 'countdown':
      return <Countdown plan={plan} d={d} />
    case 'readiness':
      return <Readiness d={d} />
    case 'week':
      return <WeekBars plan={plan} />
    case 'today':
      return <Today plan={plan} />
    case 'priorities':
      return <Priorities d={d} />
    case 'coach':
      return <Coach plan={plan} />
    case 'audit':
      return <Audit d={d} />
    case 'heat':
      return <Heat plan={plan} />
    case 'checkin':
      return <CheckIn plan={plan} />
    case 'goals':
      return <Goals />
  }
}

function Countdown({ plan, d }: { plan: Plan; d: Derived }) {
  const total = Math.max(1, diffDays(plan.examDate, plan.start))
  const elapsed = Math.min(total, Math.max(0, diffDays(plan.today, plan.start)))
  const done = plan.sessions.filter((s) => s.done).length
  const all = plan.sessions.length
  const days = Math.max(0, diffDays(plan.examDate, plan.today))
  return (
    <div className="flex h-full flex-col justify-between">
      <div>
        <div className="num headline text-[76px] leading-none" style={{ fontWeight: 300 }}>{days}</div>
        <p className="mt-1 text-[14px] text-fg2">days until {fmtDay(plan.examDate)}</p>
      </div>
      <div className="mt-6">
        <div className="mb-2 h-1.5 overflow-hidden rounded-full bg-surface3">
          <motion.div className="h-full rounded-full bg-tint" initial={{ width: 0 }} animate={{ width: `${(elapsed / total) * 100}%` }} transition={{ duration: 1, ease: [0.16, 1, 0.3, 1] }} />
        </div>
        <p className="num text-[12.5px] text-fg3">{done} of {all} sessions done, {d.alloc.daysLeft} study days left</p>
      </div>
    </div>
  )
}

function Readiness({ d }: { d: Derived }) {
  const a = d.alloc
  return (
    <div className="flex h-full flex-col items-center justify-between gap-3">
      <Ring value={a.readiness} size={128}>
        <div className="text-center">
          <div className="num text-[28px] font-light leading-none">{Math.round(a.readiness * 100)}%</div>
          <div className="mt-1 text-[11px] text-fg3">projected</div>
        </div>
      </Ring>
      <div className="w-full text-center">
        <span className="chip" style={{ color: statusColor[a.status], borderColor: `color-mix(in oklab, ${statusColor[a.status]} 40%, transparent)` }}>
          {statusText[a.status]}
        </span>
        <p className="num mt-2 text-[12.5px] text-fg3">Now {Math.round(a.currentReadiness * 100)}%</p>
      </div>
    </div>
  )
}

function WeekBars({ plan }: { plan: Plan }) {
  const nav = useNavigate()
  const label = useKindLabel()
  const ws = weekStart(plan.today)
  const days = range(ws, addDays(ws, 6))
  const caps = days.map((x) => capacityMin(plan, x))
  const max = Math.max(60, ...caps, ...days.map((x) => plan.sessions.filter((s) => s.date === x).reduce((a, s) => a + s.minutes, 0)))
  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-1 items-end gap-2" style={{ minHeight: 130 }}>
        {days.map((x, i) => {
          const ss = sessionsOn(plan, x)
          const used = ss.reduce((a, s) => a + s.minutes, 0)
          const isToday = x === plan.today
          return (
            <button key={x} onClick={() => nav('/app/planner')} className="group/b flex h-full flex-1 flex-col items-center justify-end gap-2 border-0 bg-transparent p-0" aria-label={`${fmtDay(x)}, ${fmtMin(used)} of ${fmtMin(caps[i])}`}>
              <div className="relative flex w-full flex-1 items-end overflow-hidden rounded-xl" style={{ background: 'var(--surface-2)', border: `1px solid ${isToday ? 'var(--line-2)' : 'var(--line)'}` }}>
                <div className="flex w-full flex-col-reverse" style={{ height: `${(used / max) * 100}%`, transition: 'height .6s cubic-bezier(.16,1,.3,1)' }}>
                  {ss.map((s) => (
                    <div key={s.id} className={`k-${s.kind} kbar`} style={{ height: `${(s.minutes / used) * 100}%`, opacity: s.done ? 0.45 : 1, borderTop: '1px solid var(--surface)' }} />
                  ))}
                </div>
                <div className="absolute inset-x-0 z-10" style={{ bottom: `${(caps[i] / max) * 100}%`, borderTop: '1.5px dashed var(--fg)', opacity: 0.75 }} />
              </div>
              <span className="text-[11.5px]" style={{ color: isToday ? 'var(--fg)' : 'var(--fg-3)', fontWeight: isToday ? 600 : 400 }}>{DOW_SHORT[dow(x)]}</span>
            </button>
          )
        })}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
        {allKinds(plan).map((kk) => (
          <span key={kk.id} className={`k-${kk.id} inline-flex items-center gap-1.5 text-[11.5px] text-fg2`}>
            <span className="kbar h-2 w-2 rounded-[3px]" />{label(kk.id)}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5 text-[11.5px] text-fg3"><span className="w-3 border-t border-dashed border-fg3" />Your limit</span>
      </div>
    </div>
  )
}

function Today({ plan }: { plan: Plan }) {
  const toggleDone = useStore((s) => s.toggleDone)
  const startFocus = useStore((s) => s.startFocus)
  const nav = useNavigate()
  const ss = sessionsOn(plan, plan.today)
  const cap = capacityMin(plan, plan.today)
  if (!ss.length) {
    return (
      <Empty
        title={cap === 0 ? 'A rest day' : 'Nothing planned'}
        body={cap === 0 ? `You marked ${fmtLong(plan.today).split(',')[0]} as unavailable. Rest counts.` : 'There is free time today. Open the planner to add something.'}
        action={<button className="btn btn-sm" onClick={() => nav('/app/planner')}>Open planner</button>}
      />
    )
  }
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0">
      {ss.map((s) => {
        const t = plan.topics.find((x) => x.id === s.topicId)
        const task = practiceTask(plan, s)
        return (
          <li key={s.id} className={`k-${s.kind} soft flex items-start gap-3 p-3`} style={{ opacity: s.done ? 0.55 : 1 }}>
            <button className="hit mt-0.5 border-0 bg-transparent p-0" onClick={() => toggleDone(plan.id, s.id)} aria-label={s.done ? 'Mark not done' : 'Mark done'}>
              {s.done ? <CheckCircle size={22} weight="fill" className="ktext" /> : <Circle size={22} className="text-fg3" />}
            </button>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14px] font-medium" style={{ textDecoration: s.done ? 'line-through' : 'none' }}>{t?.name ?? 'Timed mock test'}</p>
              {task && <p className="mt-0.5 text-[12.5px] leading-snug text-fg2">{task}</p>}
            </div>
            <div className="flex flex-col items-end gap-1">
              <KindTag kind={s.kind} small />
              <span className="num text-[12px] text-fg3">{fmtMin(s.minutes)}</span>
              {!s.done && (
                <button className="icon-btn" style={{ width: 28, height: 28 }} onClick={() => startFocus(plan.id, s.id)} aria-label={`Start focus timer for ${t?.name ?? 'mock test'}`} title="Start a focus timer">
                  <Play size={14} weight="fill" />
                </button>
              )}
            </div>
          </li>
        )
      })}
    </ul>
  )
}

function Priorities({ d }: { d: Derived }) {
  const nav = useNavigate()
  const top = d.alloc.analyses.slice(0, 5)
  const max = Math.max(1, top[0]?.score ?? 1)
  return (
    <div className="flex flex-col gap-3">
      {top.map((a, i) => (
        <button key={a.topic.id} onClick={() => nav('/app/insights')} className="grid grid-cols-[22px_1fr_auto] items-center gap-3 border-0 bg-transparent p-0 text-left" aria-label={`${a.topic.name}, priority ${a.score.toFixed(0)}`}>
          <span className="num text-[12px] text-fg3">{i + 1}</span>
          <span className="min-w-0">
            <span className="mb-1.5 flex items-center justify-between gap-3">
              <span className="truncate text-[13.5px] font-medium">{a.topic.name}</span>
              <span className="num shrink-0 text-[12px] text-fg3">{fmtMin(a.learn + a.practice + a.revise)}</span>
            </span>
            <span className="block h-1.5 overflow-hidden rounded-full bg-surface3">
              <motion.span className="block h-full rounded-full bg-tint" initial={{ width: 0 }} animate={{ width: `${(a.score / max) * 100}%` }} transition={{ duration: 0.9, delay: i * 0.06, ease: [0.16, 1, 0.3, 1] }} />
            </span>
          </span>
          <Dots value={a.effMastery} label="Mastery" tone="var(--fg-2)" />
        </button>
      ))}
    </div>
  )
}

const CHIPS = ['I am weak at recursion', 'Only 1 hour on Sunday', 'No study on Friday', 'I am confident in sorting']

function Coach({ plan }: { plan: Plan }) {
  const [text, setText] = useState('')
  const [log, setLog] = useState<{ q: string; a: string; ok: boolean; ai: boolean }[]>([])
  const [busy, setBusy] = useState(false)
  const submit = async (q: string) => {
    if (!q.trim() || busy) return
    setBusy(true)
    const r = await askCoach(plan, q)
    applyCoach(plan.id, r)
    setLog((l) => [{ q, a: r.message, ok: r.ok, ai: r.source === 'ai' }, ...l].slice(0, 2))
    setText('')
    setBusy(false)
  }
  return (
    <div className="flex h-full flex-col gap-3">
      <p className="text-[13.5px] text-fg2">Tell the planner what changed, or ask for advice, in plain language. It updates your ratings or hours, then you regenerate.</p>
      <form className="flex gap-2" onSubmit={(e) => (e.preventDefault(), submit(text))}>
        <label className="sr-only" htmlFor="coach-in">Tell the coach what changed</label>
        <input id="coach-in" className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="I am stuck on trees" />
        <button className="btn btn-primary" type="submit" aria-label="Send" disabled={busy}><PaperPlaneTilt size={16} weight="fill" /></button>
      </form>
      <div className="flex flex-wrap gap-1.5">
        {CHIPS.map((c) => (
          <button key={c} className="chip hover:border-line2 hover:text-fg" onClick={() => submit(c)}>{c}</button>
        ))}
      </div>
      {log.map((l, i) => (
        <motion.div key={l.q + i} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="soft p-3 text-[13px]">
          <p className="text-fg3">{l.q}{l.ai && <span className="chip ml-2" style={{ height: 18 }}>AI</span>}</p>
          <p className="mt-1" style={{ color: l.ok ? 'var(--fg)' : 'var(--danger)' }}>{l.a}</p>
        </motion.div>
      ))}
    </div>
  )
}

function Audit({ d }: { d: Derived }) {
  const nav = useNavigate()
  const v = d.validation
  return (
    <div className="flex h-full flex-col justify-between gap-4">
      <div className="flex items-center gap-3">
        <span className="grid h-11 w-11 place-items-center rounded-2xl" style={{ background: `color-mix(in oklab, ${v.ok ? 'var(--ok)' : 'var(--danger)'} 16%, var(--surface))`, color: v.ok ? 'var(--ok)' : 'var(--danger)' }}>
          <ShieldCheck size={24} weight="fill" />
        </span>
        <div>
          <p className="text-[15px] font-medium">{v.ok ? 'Within your hours' : 'Over your hours'}</p>
          <p className="text-[12.5px] text-fg3">{v.checks.filter((c) => c.pass).length} of {v.checks.length} checks pass</p>
        </div>
      </div>
      <div>
        <div className="mb-2 h-1.5 overflow-hidden rounded-full bg-surface3">
          <div className="h-full rounded-full" style={{ width: `${Math.min(100, (v.totalScheduled / Math.max(1, v.totalCapacity)) * 100)}%`, background: v.ok ? 'var(--ok)' : 'var(--danger)' }} />
        </div>
        <p className="num text-[12.5px] text-fg3">{fmtMin(v.totalScheduled)} of {fmtMin(v.totalCapacity)}</p>
      </div>
      <button className="btn btn-sm self-start" onClick={() => nav('/app/insights')}>See the proof</button>
    </div>
  )
}

function Heat({ plan }: { plan: Plan }) {
  const days = range(plan.start, addDays(plan.examDate, -1))
  const first = dow(days[0])
  const cells: (string | null)[] = [...Array(first).fill(null), ...days]
  const doneOn = (d: string) => plan.sessions.some((s) => s.date === d && s.done)
  let streak = 0
  for (let d = doneOn(plan.today) ? plan.today : addDays(plan.today, -1); d >= plan.start && doneOn(d); d = addDays(d, -1)) streak++
  // the most anyone studied on one day sets the scale, so the darkest shade is always reachable
  const doneByDay = new Map<string, number>()
  for (const s of plan.sessions) if (s.done) doneByDay.set(s.date, (doneByDay.get(s.date) ?? 0) + s.minutes)
  const top = Math.max(60, ...doneByDay.values())
  return (
    <div>
      <div className="grid grid-flow-col justify-start gap-1" style={{ gridTemplateRows: 'repeat(7, 18px)', gridAutoColumns: '18px' }} role="img" aria-label="Map of study days. Darker means more studied.">
        {cells.map((x, i) => {
          if (!x) return <span key={i} />
          const used = plan.sessions.filter((s) => s.date === x).reduce((a, s) => a + s.minutes, 0)
          const done = doneByDay.get(x) ?? 0
          const cap = capacityMin(plan, x)
          const past = x < plan.today
          return (
            <span
              key={x}
              title={`${fmtDay(x)}: ${fmtMin(done)} studied${used > done ? `, ${fmtMin(used - done)} still planned` : ''}`}
              style={{
                width: 18,
                height: 18,
                borderRadius: 5,
                background: done > 0 ? heatBg(done / top) : 'transparent',
                border: done > 0 ? '1px solid transparent' : cap === 0 ? '1px dashed var(--line-2)' : used > 0 && !past ? '1px solid color-mix(in oklab, var(--tint) 35%, transparent)' : '1px solid var(--line)',
                outline: x === plan.today ? '1.5px solid var(--fg)' : past && used > 0 && done === 0 ? '1px solid var(--danger)' : 'none',
                outlineOffset: 1,
              }}
            />
          )
        })}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        {streak > 0 && (
          <span className="chip" style={{ color: 'var(--revise)' }}>
            <Flame size={13} weight="fill" />{streak} day streak
          </span>
        )}
        <span className="inline-flex items-center gap-1.5 text-[12px] text-fg3" aria-hidden>
          Less
          {[0, 0.25, 0.5, 0.75, 1].map((l) => <span key={l} className="h-3 w-3 rounded-[4px]" style={{ background: heatBg(l) }} />)}
          More
        </span>
      </div>
    </div>
  )
}

export type { Kind }

function CheckIn({ plan }: { plan: Plan }) {
  const setMastery = useStore((s) => s.setMastery)
  const rows = plan.topics.filter((t) => t.credit > 0).sort((a, b) => b.credit - a.credit).slice(0, 3)
  if (!rows.length) return <Empty title="Nothing to rate yet" body="Finish a session and its topic appears here, so you can say how it feels now." />
  return (
    <div className="flex flex-col gap-3">
      <p className="text-[12.5px] text-fg3">How do these feel now? Your answer reshapes the next plan.</p>
      {rows.map((t) => (
        <div key={t.id} className="soft flex items-center justify-between gap-3 p-3">
          <div className="min-w-0">
            <p className="truncate text-[13.5px] font-medium">{t.name}</p>
            <p className="num text-[12px] text-fg3">{fmtMin(t.credit)} studied</p>
          </div>
          <Dots value={t.mastery} label={`${t.name} mastery now`} onChange={(v) => setMastery(plan.id, t.id, v)} tone="var(--practice)" cell={20} />
        </div>
      ))}
    </div>
  )
}

function Goals() {
  const { plans, activeId, setActive, toast } = useStore()
  const nav = useNavigate()
  const rows = [...plans].sort((x, y) => Number(!!x.sample) - Number(!!y.sample)).map((p) => {
    const a = computeAllocation(p)
    return { p, a }
  })
  return (
    <div className="flex flex-col gap-2">
      {rows.map(({ p, a }) => (
        <button
          key={p.id}
          onClick={() => { setActive(p.id); if (p.id !== activeId) toast(`Switched to ${p.name}`) }}
          className="soft flex w-full items-center justify-between gap-3 p-3 text-left"
          style={p.id === activeId ? { borderColor: 'var(--tint)' } : undefined}
          aria-current={p.id === activeId}
        >
          <span className="min-w-0">
            <span className="block truncate text-[13.5px] font-medium">{p.name}</span>
            <span className="num text-[12px] text-fg3">{a.daysLeft} days left{p.sample ? ', sample' : ''}</span>
          </span>
          <span className="num text-[13px]" style={{ color: statusColor[a.status] }}>{Math.round(a.readiness * 100)}%</span>
        </button>
      ))}
      <button className="btn btn-ghost btn-sm self-start" onClick={() => nav('/setup')}>New goal</button>
    </div>
  )
}
