import { useState } from 'react'
import { FlagCheckered, PencilSimple, Plus, Trash } from '@phosphor-icons/react'
import { addDays, fmtLong, fmtMin } from '../engine/dates'
import { capacityMin, blockedMin, sessionsOn, usedMin } from '../engine/scheduler'
import type { CalEvent, EventType, Plan } from '../engine/types'
import { SWATCHES, allKinds, labelOf } from '../lib/kinds'
import { useStore } from '../store'
import { ColorPicker, Select, Stepper } from './controls'
import { KindTag } from './ui'

const MINUTES = [15, 30, 45, 60, 75, 90, 120, 150, 180]
const EVENT_TYPES: { value: EventType; label: string }[] = [
  { value: 'event', label: 'Event' },
  { value: 'milestone', label: 'Milestone' },
  { value: 'deadline', label: 'Deadline' },
]

/** Everything about one day: its hours, events and sessions. Used by the Planner and the Calendar. */
export default function DayPanel({ plan, date, onOpenSession }: { plan: Plan; date: string; onOpenSession?: (id: string) => void }) {
  const { setOverride, addSession, addEvent, updateEvent, removeEvent, toast } = useStore()
  const kinds = allKinds(plan)
  const last = addDays(plan.examDate, -1)
  const inPlan = date >= plan.start && date <= last
  const canAdd = date >= plan.today && date <= last
  const cap = capacityMin(plan, date)
  const used = usedMin(plan, date)
  const blocked = blockedMin(plan, date)
  const hasOverride = date in plan.overrides
  const events = (plan.events ?? []).filter((e) => date >= e.date && date <= addDays(e.date, Math.max(1, e.days) - 1))
  const sessions = sessionsOn(plan, date)

  const [topicId, setTopicId] = useState(plan.topics[0]?.id ?? '')
  const [kind, setKind] = useState<string>('practice')
  const [minutes, setMinutes] = useState(45)

  const empty = { title: '', type: 'event' as EventType, days: 1, color: SWATCHES[4], blocks: 0, note: '' }
  const [form, setForm] = useState(empty)
  const [editing, setEditing] = useState<string | null>(null)
  const startEdit = (e: CalEvent) => {
    setEditing(e.id)
    setForm({ title: e.title, type: e.type, days: e.days, color: e.color, blocks: e.blocks / 60, note: e.note ?? '' })
  }
  const saveEvent = () => {
    if (!form.title.trim()) return toast('Give the event a title', 'error')
    const payload = { title: form.title.trim().slice(0, 80), type: form.type, days: form.days, color: form.color, blocks: Math.round(form.blocks * 60), note: form.note.trim().slice(0, 200) }
    if (editing) {
      updateEvent(plan.id, editing, payload)
      toast('Event updated', 'ok')
    } else {
      addEvent(plan.id, { ...payload, date })
      toast('Event added', 'ok')
    }
    setForm(empty)
    setEditing(null)
  }

  return (
    <div className="flex flex-col gap-8">
      <p className="text-[13.5px] text-fg2">{fmtLong(date)}{date === plan.examDate ? ', exam day' : ''}</p>

      {date === plan.examDate && (
        <div className="soft flex items-center gap-3 p-4">
          <FlagCheckered size={22} weight="fill" style={{ color: 'var(--mock)' }} />
          <p className="text-[14px]">This is the exam day for {plan.name}.</p>
        </div>
      )}

      {inPlan && (
        <section>
          <h3 className="text-[14px] font-medium">Hours available</h3>
          <p className="mb-3 mt-1 text-[13px] text-fg2">
            {hasOverride ? 'Set for this date only.' : 'From your weekly hours.'} {fmtMin(used)} planned.
            {blocked > 0 ? ` Events take ${fmtMin(blocked)} away.` : ''}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Stepper
              label={`hours on ${date}`}
              value={(plan.overrides[date] ?? plan.weekly[(new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7]) || 0}
              max={16}
              onChange={(v) => setOverride(plan.id, date, v)}
            />
            {hasOverride && <button className="btn btn-ghost btn-sm" onClick={() => setOverride(plan.id, date, null)}>Use weekly hours</button>}
          </div>
          {used > cap && <p className="mt-3 text-[13px]" style={{ color: 'var(--danger)' }}>This day has more planned than its limit. Move something or regenerate.</p>}
        </section>
      )}

      <section>
        <h3 className="text-[14px] font-medium">Sessions</h3>
        {sessions.length === 0 ? (
          <p className="mt-2 text-[13px] text-fg2">{inPlan ? 'Nothing planned.' : 'This day is outside the plan.'}</p>
        ) : (
          <ul className="m-0 mt-3 flex list-none flex-col gap-2 p-0">
            {sessions.map((s) => (
              <li key={s.id}>
                <button
                  className={`k-${s.kind} soft flex w-full items-center justify-between gap-3 p-3 text-left`}
                  onClick={() => onOpenSession?.(s.id)}
                  disabled={!onOpenSession}
                  style={{ opacity: s.done ? 0.55 : 1 }}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[13.5px] font-medium" style={{ textDecoration: s.done ? 'line-through' : 'none' }}>{plan.topics.find((t) => t.id === s.topicId)?.name ?? 'Timed mock test'}</span>
                    <span className="num text-[12px] text-fg3">{fmtMin(s.minutes)}</span>
                  </span>
                  <KindTag kind={s.kind} small />
                </button>
              </li>
            ))}
          </ul>
        )}
        {canAdd && (
          <div className="mt-4 flex flex-col gap-3">
            <p className="text-[13px] font-medium text-fg2">Add a session</p>
            <Select label="Session type" value={kind} onChange={(v) => setKind(String(v))} options={kinds.map((k) => ({ value: k.id, label: k.label }))} />
            {kind !== 'mock' && <Select label="Topic" value={topicId} onChange={(v) => setTopicId(String(v))} options={plan.topics.map((t) => ({ value: t.id, label: t.name }))} />}
            <Select label="Length" value={minutes} onChange={(v) => setMinutes(Number(v))} options={MINUTES.map((m) => ({ value: m, label: fmtMin(m) }))} />
            <button
              className="btn btn-primary self-start"
              onClick={() => {
                const r = addSession(plan.id, { date, topicId: kind === 'mock' ? null : topicId, kind, minutes })
                toast(r.ok ? 'Session added and pinned' : (r.reason ?? 'That does not fit'), r.ok ? 'ok' : 'error')
              }}
            >
              <Plus size={16} />Add {labelOf(plan, kind).toLowerCase()} session
            </button>
          </div>
        )}
      </section>

      <section>
        <h3 className="text-[14px] font-medium">Events</h3>
        <p className="mb-3 mt-1 text-[13px] text-fg2">Things in your life that are not study: a trip, another exam, a deadline. They can take study time away.</p>
        {events.length > 0 && (
          <ul className="m-0 mb-4 flex list-none flex-col gap-2 p-0">
            {events.map((e) => (
              <li key={e.id} className="soft flex items-center gap-3 p-3">
                <span className="h-8 w-1.5 shrink-0 rounded-full" style={{ background: e.color }} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13.5px] font-medium">{e.title}</span>
                  <span className="num text-[12px] text-fg3">
                    {EVENT_TYPES.find((t) => t.value === e.type)?.label}{e.days > 1 ? `, ${e.days} days` : ''}{e.blocks ? `, takes ${fmtMin(e.blocks)}` : ''}
                  </span>
                </span>
                <button className="icon-btn" aria-label={`Edit ${e.title}`} onClick={() => startEdit(e)}><PencilSimple size={15} /></button>
                <button className="icon-btn" aria-label={`Delete ${e.title}`} onClick={() => { removeEvent(plan.id, e.id); if (editing === e.id) { setEditing(null); setForm(empty) } }}><Trash size={15} /></button>
              </li>
            ))}
          </ul>
        )}
        <div className="soft flex flex-col gap-3 p-4">
          <p className="text-[13px] font-medium">{editing ? 'Edit event' : 'New event on this day'}</p>
          <label className="sr-only" htmlFor="ev-title">Title</label>
          <input id="ev-title" className="input" placeholder="Title, for example Physics lab report due" value={form.title} maxLength={80} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <Select label="Type" value={form.type} onChange={(v) => setForm({ ...form, type: v as EventType })} options={EVENT_TYPES} />
          <div className="flex flex-wrap items-center gap-4">
            <div>
              <p className="mb-1.5 text-[12px] text-fg3">Days it covers</p>
              <Stepper label="days" value={form.days} min={1} max={30} step={1} format={(v) => `${v}`} onChange={(v) => setForm({ ...form, days: v })} />
            </div>
            <div>
              <p className="mb-1.5 text-[12px] text-fg3">Study time it takes each day</p>
              <Stepper label="hours it takes" value={form.blocks} min={0} max={12} onChange={(v) => setForm({ ...form, blocks: v })} />
            </div>
          </div>
          <ColorPicker label="Event colour" value={form.color} onChange={(c) => setForm({ ...form, color: c })} />
          <label className="sr-only" htmlFor="ev-note">Note</label>
          <input id="ev-note" className="input" placeholder="Note (optional)" value={form.note} maxLength={200} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          <div className="flex gap-2">
            <button className="btn btn-primary btn-sm" onClick={saveEvent}>{editing ? 'Save changes' : 'Add event'}</button>
            {editing && <button className="btn btn-ghost btn-sm" onClick={() => { setEditing(null); setForm(empty) }}>Cancel</button>}
          </div>
        </div>
      </section>
    </div>
  )
}
