import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { CaretDown, Plus, Sparkle, Trash } from '@phosphor-icons/react'
import type { Topic } from '../engine/types'
import { SWATCHES } from '../lib/kinds'
import { Dots } from './ui'

const MASTERY_LABEL = ['', 'Brand new', 'Shaky', 'Getting there', 'Solid', 'Exam ready']

export default function TopicEditor({
  topics,
  onChange,
  onAdd,
  onRemove,
  onAddMany,
  onEnrich,
}: {
  topics: Topic[]
  onChange: (id: string, patch: Partial<Topic>) => void
  onAdd: (name: string) => void
  onRemove: (id: string) => void
  onAddMany?: (names: string[]) => void
  /** fills in importance, prerequisites and tasks for one topic, and says how it went */
  onEnrich?: (id: string) => Promise<string>
}) {
  const [enriching, setEnriching] = useState<string | null>(null)
  const [enrichNote, setEnrichNote] = useState<Record<string, string>>({})
  const [name, setName] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [paste, setPaste] = useState(false)
  const [bulk, setBulk] = useState('')
  const names = bulk.split('\n').map((l) => l.replace(/^[\s\-*\d.)]+/, '').trim()).filter(Boolean)
  const add = () => {
    if (!name.trim()) return
    onAdd(name.trim())
    setName('')
  }
  return (
    <div>
      <div className="hidden grid-cols-[minmax(0,1fr)_150px_170px_76px] gap-4 px-4 pb-2 text-[12px] text-fg3 md:grid">
        <span>Topic</span>
        <span>Importance in exam</span>
        <span>Your mastery</span>
        <span />
      </div>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        <AnimatePresence initial={false}>
          {topics.map((t) => {
            const isOpen = open === t.id
            return (
              <motion.li key={t.id} layout="position" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }} className="card-flat overflow-hidden">
                <div className="grid items-center gap-3 p-3 md:grid-cols-[minmax(0,1fr)_150px_170px_76px] md:gap-4 md:px-4">
                  <label className="sr-only" htmlFor={`n-${t.id}`}>Topic name</label>
                  <input id={`n-${t.id}`} className="input border-transparent bg-transparent px-0 text-[14.5px] font-medium" value={t.name} onChange={(e) => onChange(t.id, { name: e.target.value })} />
                  <div>
                    <span className="mb-0.5 block text-[11.5px] text-fg3 md:hidden">Importance</span>
                    <Dots value={t.importance} label={`${t.name} importance`} onChange={(v) => onChange(t.id, { importance: v })} />
                  </div>
                  <div>
                    <span className="mb-0.5 block text-[11.5px] text-fg3 md:hidden">Mastery</span>
                    <div className="flex items-center gap-2">
                      <Dots value={t.mastery} label={`${t.name} mastery`} onChange={(v) => onChange(t.id, { mastery: v, credit: 0 })} tone="var(--practice)" />
                      <span className="hidden whitespace-nowrap text-[11.5px] text-fg3 xl:block">{MASTERY_LABEL[t.mastery]}</span>
                    </div>
                  </div>
                  <div className="flex items-center justify-self-end">
                    <button className="icon-btn" onClick={() => setOpen(isOpen ? null : t.id)} aria-expanded={isOpen} aria-label={`More options for ${t.name}`}>
                      <CaretDown size={16} style={{ transform: isOpen ? 'rotate(180deg)' : 'none', transition: 'transform .2s ease' }} />
                    </button>
                    <button className="icon-btn" onClick={() => onRemove(t.id)} aria-label={`Remove ${t.name}`}>
                      <Trash size={16} />
                    </button>
                  </div>
                </div>
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }} className="overflow-hidden">
                      <div className="grid gap-6 border-t border-line p-4 md:grid-cols-2">
                        {onEnrich && (
                          <div className="flex flex-wrap items-center gap-3 md:col-span-2">
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={enriching !== null}
                              onClick={async () => {
                                setEnriching(t.id)
                                const note = await onEnrich(t.id)
                                setEnrichNote((n) => ({ ...n, [t.id]: note }))
                                setEnriching(null)
                              }}
                            >
                              <Sparkle size={14} weight="fill" />{enriching === t.id ? 'Filling in…' : 'Fill in importance, prerequisites and tasks'}
                            </button>
                            {enrichNote[t.id] && <span className="text-[12.5px] text-fg3">{enrichNote[t.id]}</span>}
                          </div>
                        )}
                        <div>
                          <p className="text-[13px] font-medium">Build on</p>
                          <p className="mb-3 mt-0.5 text-[12.5px] text-fg3">Topics that should be learned first.</p>
                          <div className="flex flex-wrap gap-1.5">
                            {topics.filter((o) => o.id !== t.id).map((o) => {
                              const on = t.prereqs.includes(o.id)
                              const blocked = !on && o.prereqs.includes(t.id)
                              return (
                                <button
                                  key={o.id}
                                  type="button"
                                  disabled={blocked}
                                  aria-pressed={on}
                                  title={blocked ? `${o.name} already builds on this topic` : undefined}
                                  onClick={() => onChange(t.id, { prereqs: on ? t.prereqs.filter((p) => p !== o.id) : [...t.prereqs, o.id] })}
                                  className="chip"
                                  style={on ? { background: 'var(--tint)', color: 'var(--on-tint)', borderColor: 'transparent' } : { opacity: blocked ? 0.4 : 1 }}
                                >
                                  {o.name}
                                </button>
                              )
                            })}
                            {topics.length < 2 && <span className="text-[12.5px] text-fg3">Add another topic first.</span>}
                          </div>
                        </div>
                        <div className="md:col-span-2">
                          <p className="text-[13px] font-medium">Colour</p>
                          <p className="mb-3 mt-0.5 text-[12.5px] text-fg3">A small stripe on this topic's sessions so you can spot it in the planner. Optional.</p>
                          <div className="flex flex-wrap items-center gap-2" role="group" aria-label={`${t.name} colour`}>
                            {SWATCHES.map((c) => (
                              <button key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={t.color === c} onClick={() => onChange(t.id, { color: c })} className="h-6 w-6 rounded-full border-0 p-0" style={{ background: c, boxShadow: t.color === c ? `0 0 0 2px var(--surface), 0 0 0 4px ${c}` : 'inset 0 0 0 1px rgb(0 0 0 / .18)' }} />
                            ))}
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange(t.id, { color: undefined })} disabled={!t.color}>None</button>
                          </div>
                        </div>
                        <div>
                          <label htmlFor={`t-${t.id}`} className="text-[13px] font-medium">Practice tasks</label>
                          <p className="mb-3 mt-0.5 text-[12.5px] text-fg3">One per line. They rotate through your practice sessions.</p>
                          <textarea
                            id={`t-${t.id}`}
                            className="input"
                            rows={4}
                            style={{ height: 'auto', padding: '10px 14px', resize: 'vertical', lineHeight: 1.5 }}
                            value={(t.tasks ?? []).join('\n')}
                            onChange={(e) => onChange(t.id, { tasks: e.target.value.split('\n') })}
                            onBlur={(e) => onChange(t.id, { tasks: e.target.value.split('\n').map((x) => x.trim()).filter(Boolean) })}
                          />
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.li>
            )
          })}
        </AnimatePresence>
      </ul>
      <form className="mt-3 flex gap-2" onSubmit={(e) => (e.preventDefault(), add())}>
        <label className="sr-only" htmlFor="new-topic">New topic</label>
        <input id="new-topic" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Add a topic, for example Pointers" />
        <button className="btn" type="submit"><Plus size={16} />Add topic</button>
        <button className="btn btn-ghost" type="button" onClick={() => setPaste((v) => !v)} aria-expanded={paste}>Paste a list</button>
      </form>
      {paste && (
        <div className="mt-3 flex flex-col gap-3">
          <label htmlFor="bulk-topics" className="text-[13px] text-fg2">One topic per line. Bullets and numbers are ignored.</label>
          <textarea id="bulk-topics" className="input" rows={6} style={{ height: 'auto', padding: '10px 14px', lineHeight: 1.5 }} value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder={'Pointers\nMemory management\nConcurrency'} />
          <button
            className="btn btn-primary self-start"
            disabled={!names.length}
            onClick={() => {
              if (onAddMany) onAddMany(names)
              else names.forEach(onAdd)
              setBulk('')
              setPaste(false)
            }}
          >
            Add {names.length || ''} topic{names.length === 1 ? '' : 's'}
          </button>
        </div>
      )}
    </div>
  )
}
