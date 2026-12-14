import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { motion } from 'motion/react'
import { CalendarDots, CaretLeft, CaretRight, CheckCircle, Circle, FlagCheckered, LockSimple, LockSimpleOpen, PencilSimple, Play, Trash } from '@phosphor-icons/react'
import { addDays, dayNum, diffDays, dowLabels, fmtDay, fmtMin, fmtShort, range, weekStart, dow } from '../engine/dates'
import { practiceTask, sessionWhy } from '../engine/explain'
import { capacityMin, sessionsOn, usedMin } from '../engine/scheduler'
import type { Plan, Session } from '../engine/types'
import { Select } from '../components/controls'
import DayPanel from '../components/DayDrawer'
import { Drawer, Empty, KindTag } from '../components/ui'
import { useDerived } from '../lib/derived'
import { allKinds } from '../lib/kinds'
import { useActivePlan, useKindLabel, useStore } from '../store'

type Drag = { type: 'session'; session: Session } | { type: 'topic'; topicId: string; name: string }

const MINUTES = [15, 30, 45, 60, 75, 90, 120, 150, 180]

export default function Planner() {
  const plan = useActivePlan()!
  const { alloc } = useDerived(plan)
  const label = useKindLabel()
  const nav = useNavigate()
  const [params] = useSearchParams()
  const { moveSession, addFromDeferred, toast, toggleDone, toggleLock, removeSession, undo } = useStore()
  const kinds = allKinds(plan)
  const first = weekStart(plan.start)
  const last = weekStart(addDays(plan.examDate, -1))
  const [ws, setWs] = useState(() => {
    const asked = params.get('d')
    const t = weekStart(asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : plan.today)
    return t < first ? first : t > last ? last : t
  })
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const [open, setOpen] = useState<string | null>(null)
  const [dayOpen, setDayOpen] = useState<string | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [bad, setBad] = useState<string | null>(null)
  const filter = new Set(kinds.map((k) => k.id).filter((id) => !hidden.has(id)))

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable || open || dayOpen) return
      if (e.key === 'ArrowLeft') setWs((w) => (w > first ? addDays(w, -7) : w))
      if (e.key === 'ArrowRight') setWs((w) => (w < last ? addDays(w, 7) : w))
      if (e.key === 't') {
        const t = weekStart(plan.today)
        setWs(t < first ? first : t > last ? last : t)
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [first, last, plan.today, open, dayOpen])

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 170, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  )
  const weeks = useMemo(() => {
    const out: string[] = []
    for (let w = first; w <= last; w = addDays(w, 7)) out.push(w)
    return out
  }, [first, last])
  const days = range(ws, addDays(ws, 6))
  const lastStudy = addDays(plan.examDate, -1)
  const weekUsed = days.reduce((a, d) => a + usedMin(plan, d), 0)
  const weekCap = days.reduce((a, d) => a + (d >= plan.start && d <= lastStudy ? capacityMin(plan, d) : 0), 0)
  const deferred = alloc.analyses.filter((a) => a.deferred)
  const sel = plan.sessions.find((s) => s.id === open) ?? null
  const dragMin = drag ? (drag.type === 'session' ? drag.session.minutes : 45) : 0
  const dragFrom = drag?.type === 'session' ? drag.session.date : null

  const onStart = (e: DragStartEvent) => {
    const id = String(e.active.id)
    if (id.startsWith('s:')) {
      const s = plan.sessions.find((x) => x.id === id.slice(2))
      if (s) setDrag({ type: 'session', session: s })
    } else {
      const a = alloc.byId[id.slice(2)]
      if (a) setDrag({ type: 'topic', topicId: a.topic.id, name: a.topic.name })
    }
  }
  const onEnd = (e: DragEndEvent) => {
    const d = drag
    setDrag(null)
    if (!d || !e.over) return
    const date = String(e.over.id).slice(2)
    const r = d.type === 'session' ? moveSession(plan.id, d.session.id, date) : addFromDeferred(plan.id, d.topicId, date)
    if (!r.ok) {
      toast(r.reason ?? 'That does not fit', 'error')
      setBad(date)
      setTimeout(() => setBad(null), 320)
    } else if (d.type === 'session' && d.session.date !== date) {
      toast(`Moved to ${fmtDay(date)} and pinned so it stays put when you regenerate.`, 'ok', { label: 'Undo', run: undo })
    } else if (d.type === 'topic') {
      toast(`${d.name} added on ${fmtDay(date)}. Regenerate to re-balance the rest.`, 'ok')
    }
  }

  const toggleKind = (id: string) =>
    setHidden((h) => {
      const n = new Set(h)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n.size >= kinds.length ? new Set() : n
    })

  return (
    <div className="mx-auto max-w-[1400px]">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="headline text-[34px] md:text-[44px]">Planner</h1>
          <p className="mt-2 max-w-[62ch] text-[15px] text-fg2">Drag a session to another day. Days light up green when it fits and red when it would break your hours. Click a date to change its hours or add a session or event.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn btn-sm" onClick={() => nav('/app/calendar')}><CalendarDots size={15} />Full calendar</button>
          {kinds.map((k) => (
            <button key={k.id} onClick={() => toggleKind(k.id)} aria-pressed={filter.has(k.id)} className={`k-${k.id} chip`} style={filter.has(k.id) ? { background: 'color-mix(in oklab, var(--k) 14%, var(--surface))', borderColor: 'color-mix(in oklab, var(--k) 40%, transparent)', color: 'var(--k)' } : { opacity: 0.5 }}>
              <span className="kbar h-2 w-2 rounded-[3px]" />{k.label}
            </button>
          ))}
        </div>
      </div>

      <div className="card-flat scroll-thin mb-4 flex items-center gap-3 overflow-x-auto p-3" aria-label="Weeks">
        {weeks.map((w, i) => {
          const wd = range(w, addDays(w, 6))
          const used = wd.reduce((a, d) => a + usedMin(plan, d), 0)
          const cap = wd.reduce((a, d) => a + (d >= plan.start && d <= lastStudy ? capacityMin(plan, d) : 0), 0)
          const on = w === ws
          return (
            <button key={w} onClick={() => setWs(w)} className="relative shrink-0 rounded-2xl border px-3 py-2 text-left" style={{ background: on ? 'var(--surface-3)' : 'transparent', borderColor: on ? 'var(--line-2)' : 'var(--line)', minWidth: 92 }} aria-current={on}>
              <span className="block text-[12px] text-fg3">Week {i + 1}</span>
              <span className="num block text-[13px]">{fmtShort(w)}</span>
              <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-surface3"><span className="block h-full rounded-full bg-tint" style={{ width: `${cap ? Math.min(100, (used / cap) * 100) : 0}%` }} /></span>
            </button>
          )
        })}
      </div>

      <DndContext sensors={sensors} onDragStart={onStart} onDragEnd={onEnd} onDragCancel={() => setDrag(null)}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <button className="icon-btn" disabled={ws <= first} onClick={() => setWs(addDays(ws, -7))} aria-label="Previous week"><CaretLeft size={18} /></button>
            <h2 className="num text-[15px] font-medium">{fmtShort(ws)} to {fmtShort(addDays(ws, 6))}</h2>
            <button className="icon-btn" disabled={ws >= last} onClick={() => setWs(addDays(ws, 7))} aria-label="Next week"><CaretRight size={18} /></button>
          </div>
          <p className="num text-[13px] text-fg2">{fmtMin(weekUsed)} planned of {fmtMin(weekCap)} available</p>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
          {days.map((d) => (
            <Day key={d} plan={plan} date={d} filter={filter} dragMin={dragMin} dragFrom={dragFrom} dragging={!!drag} shake={bad === d} onOpen={setOpen} onDay={setDayOpen} />
          ))}
        </div>

        <section className="mt-6 grid gap-4 lg:grid-cols-[1fr_1.2fr]">
          <div className="card-flat p-5">
            <h2 className="text-[14px] font-medium">Waiting for time</h2>
            <p className="mb-4 mt-1 text-[13px] text-fg2">Topics that did not fit your hours. Drag one onto a day with 45 free minutes.</p>
            {deferred.length === 0 ? (
              <Empty title="Everything fits" body="Every topic has hours in the plan. If you shorten your availability, lower priority topics will wait here." />
            ) : (
              <div className="flex flex-col gap-2">
                {deferred.map((a) => (
                  <TrayItem key={a.topic.id} id={a.topic.id} name={a.topic.name} score={a.score} />
                ))}
              </div>
            )}
          </div>
          <div className="card-flat p-5">
            <h2 className="text-[14px] font-medium">Colour key</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {kinds.map((k) => (
                <div key={k.id} className={`k-${k.id} flex gap-3`}>
                  <span className="kbar mt-1 h-8 w-1.5 shrink-0 rounded-full" />
                  <div className="min-w-0">
                    <p className="truncate text-[13.5px] font-medium">{k.label}</p>
                    <p className="text-[12.5px] text-fg2">{{ learn: 'First pass at a new topic.', practice: 'Hands on questions and tasks.', revise: 'Spaced recall so it sticks.', mock: 'Timed test close to the exam.' }[k.base]}{!k.builtin ? ' (your own type)' : ''}</p>
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-4 text-[12.5px] text-fg3">Rename, recolour or add types in Settings.</p>
          </div>
        </section>

        <DragOverlay dropAnimation={{ duration: 180 }}>
          {drag && (
            <div className={`k-${drag.type === 'session' ? drag.session.kind : 'learn'} kbg rounded-xl p-3 text-[13px] font-medium`} style={{ boxShadow: '0 24px 50px -14px rgb(0 0 0 / .7)', transform: 'rotate(-2deg)', width: 190 }}>
              {drag.type === 'session' ? plan.topics.find((t) => t.id === drag.session.topicId)?.name ?? 'Timed mock test' : drag.name}
              <span className="num ml-2 text-fg2">{fmtMin(dragMin)}</span>
            </div>
          )}
        </DragOverlay>
      </DndContext>

      <Drawer open={!!sel} onClose={() => setOpen(null)} title={sel ? `${label(sel.kind)} session` : ''}>
        {sel && <Detail key={sel.id} plan={plan} s={sel} alloc={alloc} onClose={() => setOpen(null)} toggleDone={toggleDone} toggleLock={toggleLock} remove={removeSession} />}
      </Drawer>
      <Drawer open={!!dayOpen} onClose={() => setDayOpen(null)} title={dayOpen ? fmtDay(dayOpen) : ''}>
        {dayOpen && <DayPanel key={dayOpen} plan={plan} date={dayOpen} onOpenSession={(id) => { setDayOpen(null); setOpen(id) }} />}
      </Drawer>
    </div>
  )
}

function Day({ plan, date, filter, dragMin, dragFrom, dragging, shake, onOpen, onDay }: { plan: Plan; date: string; filter: Set<string>; dragMin: number; dragFrom: string | null; dragging: boolean; shake: boolean; onOpen: (id: string) => void; onDay: (d: string) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: `d:${date}` })
  const label = useKindLabel()
  const last = addDays(plan.examDate, -1)
  const inWindow = date >= plan.today && date <= last
  const isExam = date === plan.examDate
  const outside = !isExam && (date < plan.start || date > last)
  const cap = date >= plan.start && date <= last ? capacityMin(plan, date) : 0
  const used = usedMin(plan, date)
  const ss = sessionsOn(plan, date).filter((s) => filter.has(s.kind))
  const events = (plan.events ?? []).filter((e) => date >= e.date && date <= addDays(e.date, Math.max(1, e.days) - 1))
  const fits = inWindow && (date === dragFrom || used + dragMin <= cap)
  const pct = cap ? Math.min(100, (used / cap) * 100) : 0
  const full = cap > 0 && used >= cap
  const over = used > cap
  let border = 'var(--line)'
  if (dragging && inWindow) border = fits ? 'color-mix(in oklab, var(--practice) 55%, transparent)' : 'color-mix(in oklab, var(--danger) 55%, transparent)'
  if (dragging && isOver) border = fits ? 'var(--practice)' : 'var(--danger)'
  return (
    <div
      ref={setNodeRef}
      className={`flex min-h-[200px] min-w-0 flex-col rounded-[18px] border p-2.5 ${shake ? 'shake' : ''}`}
      style={{
        background: isExam ? 'color-mix(in oklab, var(--mock) 8%, var(--surface))' : 'var(--surface)',
        borderColor: border,
        opacity: outside ? 0.45 : date < plan.today && !isExam ? 0.62 : 1,
        transition: 'border-color .15s ease, background-color .2s ease',
      }}
    >
      <button
        className="mb-2 flex w-full items-start justify-between rounded-xl border-0 bg-transparent px-1 py-0.5 text-left hover:bg-surface2"
        onClick={() => !outside && onDay(date)}
        disabled={outside}
        aria-label={isExam ? `${fmtDay(date)}, exam day` : outside ? `${fmtDay(date)}, outside the plan` : `${fmtDay(date)}, ${fmtMin(used)} of ${fmtMin(cap)}. Edit this day`}
      >
        <span>
          <span className="block text-[11.5px] text-fg3">{dowLabels()[(dow(date) + (dowLabels()[0] === 'Sun' ? 1 : 0)) % 7]}</span>
          <span className="num block text-[19px] leading-none" style={{ fontWeight: date === plan.today ? 700 : 400 }}>{dayNum(date)}</span>
        </span>
        {isExam ? (
          <span className="chip k-mock kbg ktext"><FlagCheckered size={12} weight="fill" />Exam</span>
        ) : outside ? null : (
          <span className="num text-right text-[11.5px]" style={{ color: over ? 'var(--danger)' : full ? 'var(--fg)' : 'var(--fg-2)' }}>
            {cap || used ? `${fmtMin(used)}/${fmtMin(cap)}` : 'Off'}
          </span>
        )}
      </button>
      {!isExam && cap > 0 && (
        <div className="mx-1 mb-2 h-1 overflow-hidden rounded-full bg-surface3">
          <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${pct}%`, background: over ? 'var(--danger)' : full ? 'var(--fg)' : 'var(--practice)' }} />
        </div>
      )}
      <div className="flex flex-1 flex-col gap-1.5">
        {events.map((e) => (
          <button key={e.id} className="block w-full truncate rounded-lg border-0 px-2 py-1 text-left text-[11.5px] font-medium" onClick={() => onDay(date)} style={{ background: `color-mix(in oklab, ${e.color} 18%, var(--surface))`, borderLeft: `3px solid ${e.color}` }} title={e.title}>{e.title}</button>
        ))}
        {ss.map((s) => (
          <Card key={s.id} plan={plan} s={s} onOpen={onOpen} label={label(s.kind)} />
        ))}
        {ss.length === 0 && events.length === 0 && !isExam && (
          <button className="m-auto border-0 bg-transparent px-2 py-3 text-center text-[12px] text-fg3 hover:text-fg" onClick={() => !outside && onDay(date)} disabled={outside}>
            {outside ? 'Outside the plan' : cap === 0 ? 'No time set' : inWindow ? `${fmtMin(cap)} free` : ''}
          </button>
        )}
      </div>
    </div>
  )
}

function Card({ plan, s, onOpen, label }: { plan: Plan; s: Session; onOpen: (id: string) => void; label: string }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `s:${s.id}` })
  const t = plan.topics.find((x) => x.id === s.topicId)
  return (
    <button
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      onClick={() => onOpen(s.id)}
      className={`k-${s.kind} kbg w-full min-w-0 cursor-grab rounded-xl p-2 text-left active:cursor-grabbing`}
      style={{ opacity: isDragging ? 0.3 : s.done ? 0.55 : 1, transition: 'opacity .15s ease', borderLeft: t?.color ? `3px solid ${t.color}` : undefined }}
      aria-label={`${label}, ${t?.name ?? 'mock test'}, ${fmtMin(s.minutes)}`}
    >
      <span className="flex items-start justify-between gap-1">
        <span className="line-clamp-2 min-w-0 break-words text-[12.5px] font-medium leading-snug" style={{ textDecoration: s.done ? 'line-through' : 'none' }}>{t?.name ?? 'Timed mock test'}</span>
        {s.locked && <LockSimple size={11} weight="fill" className="mt-0.5 shrink-0 text-fg3" />}
      </span>
      <span className="mt-1 flex items-center justify-between gap-2">
        <span className="ktext truncate text-[11px] font-medium">{label}</span>
        <span className="num shrink-0 text-[11px] text-fg2">{fmtMin(s.minutes)}</span>
      </span>
    </button>
  )
}

function TrayItem({ id, name, score }: { id: string; name: string; score: number }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `t:${id}` })
  return (
    <div ref={setNodeRef} {...attributes} {...listeners} className="soft flex cursor-grab items-center justify-between gap-3 p-3 active:cursor-grabbing" style={{ opacity: isDragging ? 0.3 : 1 }}>
      <span className="min-w-0 text-[13.5px] font-medium">{name}</span>
      <span className="num shrink-0 text-[12px] text-fg3">score {score.toFixed(0)}</span>
    </div>
  )
}

function Detail({ plan, s, alloc, onClose, toggleDone, toggleLock, remove }: { plan: Plan; s: Session; alloc: ReturnType<typeof useDerived>['alloc']; onClose: () => void; toggleDone: (p: string, s: string) => void; toggleLock: (p: string, s: string) => void; remove: (p: string, s: string) => void }) {
  const t = plan.topics.find((x) => x.id === s.topicId)
  const task = practiceTask(plan, s)
  const kinds = allKinds(plan)
  const { updateSession, toast } = useStore()
  const [edit, setEdit] = useState(false)
  const apply = (patch: Parameters<typeof updateSession>[2]) => {
    const r = updateSession(plan.id, s.id, patch)
    if (!r.ok) toast(r.reason ?? 'That does not fit', 'error')
  }
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col gap-5">
      <div className={`k-${s.kind}`}>
        <KindTag kind={s.kind} />
        <h3 className="mt-3 text-[22px] font-light leading-tight tracking-tight">{t?.name ?? 'Timed mock test'}</h3>
        <p className="num mt-1 text-[13px] text-fg2">{fmtDay(s.date)}, {fmtMin(s.minutes)}, {diffDays(plan.examDate, s.date)} days before the exam</p>
      </div>
      {task && (
        <div className="soft p-4">
          <p className="text-[12px] text-fg3">Practice task</p>
          <p className="mt-1 text-[14px]">{task}</p>
        </div>
      )}
      <div className="soft p-4">
        <p className="text-[12px] text-fg3">Why this session is here</p>
        <p className="mt-1 text-[14px] leading-relaxed">{sessionWhy(plan, alloc, s)}</p>
        {s.manual && <p className="mt-2 text-[12.5px] text-fg2">You placed this one yourself, so it is pinned.</p>}
      </div>

      {edit && (
        <div className="soft flex flex-col gap-3 p-4">
          <Select label="Session type" value={s.kind} onChange={(v) => apply({ kind: String(v) })} options={kinds.map((k) => ({ value: k.id, label: k.label }))} />
          {s.kind !== 'mock' && <Select label="Topic" value={s.topicId ?? plan.topics[0]?.id ?? ''} onChange={(v) => apply({ topicId: String(v) })} options={plan.topics.map((x) => ({ value: x.id, label: x.name }))} />}
          <Select label="Length" value={s.minutes} onChange={(v) => apply({ minutes: Number(v) })} options={MINUTES.map((m) => ({ value: m, label: fmtMin(m) }))} />
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button className="btn btn-primary" onClick={() => toggleDone(plan.id, s.id)}>
          {s.done ? <Circle size={16} /> : <CheckCircle size={16} weight="fill" />}{s.done ? 'Mark not done' : 'Mark done'}
        </button>
        {!s.done && <button className="btn" onClick={() => { useStore.getState().startFocus(plan.id, s.id); onClose() }}><Play size={16} weight="fill" />Focus</button>}
        <button className="btn" onClick={() => setEdit((v) => !v)}><PencilSimple size={16} />{edit ? 'Done editing' : 'Edit'}</button>
        <button className="btn" onClick={() => toggleLock(plan.id, s.id)}>
          {s.locked ? <LockSimpleOpen size={16} /> : <LockSimple size={16} />}{s.locked ? 'Unpin' : 'Pin in place'}
        </button>
        <button className="btn btn-ghost" onClick={() => { remove(plan.id, s.id); onClose(); useStore.getState().toast('Session removed', 'info', { label: 'Undo', run: useStore.getState().undo }) }}>
          <Trash size={16} />Remove
        </button>
      </div>
    </motion.div>
  )
}
