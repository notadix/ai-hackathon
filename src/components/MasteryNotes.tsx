import { useState } from 'react'
import { Check, Sparkle } from '@phosphor-icons/react'
import type { Plan } from '../engine/types'
import { estimateMastery, type MasteryProposal } from '../lib/assist'

/** Turns a few free-form notes into proposed mastery ratings. Nothing changes until the student applies it. */
export default function MasteryNotes({ plan, onApply }: { plan: Plan; onApply: (items: MasteryProposal[]) => void }) {
  const [open, setOpen] = useState(false)
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [res, setRes] = useState<{ source: 'ai' | 'builtin'; items: MasteryProposal[]; note?: string } | null>(null)
  const [skip, setSkip] = useState<Set<string>>(new Set())
  const run = async () => {
    if (!notes.trim() || busy) return
    setBusy(true)
    setRes(await estimateMastery(plan, notes))
    setSkip(new Set())
    setBusy(false)
  }
  const chosen = res?.items.filter((i) => !skip.has(i.id)) ?? []
  return (
    <div className="card-flat p-4 md:p-5">
      <button type="button" className="flex w-full items-center justify-between gap-3 border-0 bg-transparent p-0 text-left" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span>
          <span className="block text-[14.5px] font-medium">Rate topics from your notes</span>
          <span className="block text-[12.5px] text-fg3">Write how study is going, or paste quiz results. You review the suggested ratings before anything changes.</span>
        </span>
        <Sparkle size={18} weight="fill" className="shrink-0 text-fg3" />
      </button>
      {open && (
        <div className="mt-4 flex flex-col gap-3">
          <label htmlFor="mastery-notes" className="sr-only">Notes about how your study is going</label>
          <textarea id="mastery-notes" className="input" rows={4} style={{ height: 'auto', padding: '10px 14px', lineHeight: 1.5 }} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={'Quiz on trees: 3 of 10. Sorting felt easy today.\nStill confused by recursion.'} />
          <button className="btn btn-sm self-start" onClick={run} disabled={busy || !notes.trim()}>{busy ? 'Reading…' : 'Suggest ratings'}</button>
          {res && (
            <div className="flex flex-col gap-2">
              {res.items.length === 0 && <p className="text-[13px] text-fg2">Nothing in those notes points to a change. Try naming a topic, for example “weak at recursion”.</p>}
              {res.items.map((i) => (
                <label key={i.id} className="soft flex cursor-pointer items-start gap-3 p-3 text-[13.5px]">
                  <input type="checkbox" checked={!skip.has(i.id)} onChange={() => setSkip((s) => { const n = new Set(s); if (n.has(i.id)) n.delete(i.id); else n.add(i.id); return n })} className="mt-1" />
                  <span>
                    <span className="font-medium">{i.name}</span> <span className="num text-fg3">{i.from} → {i.to} of 5</span>
                    {i.reason && <span className="block text-[12.5px] text-fg3">{i.reason}</span>}
                  </span>
                </label>
              ))}
              <p className="text-[12px] text-fg3">{res.source === 'ai' ? 'Suggested by AI.' : 'Read with the built-in rules.'}{res.note ? ` ${res.note}` : ''}</p>
              {chosen.length > 0 && (
                <button className="btn btn-primary btn-sm self-start" onClick={() => { onApply(chosen); setRes(null); setNotes('') }}>
                  <Check size={14} />Apply {chosen.length} rating{chosen.length === 1 ? '' : 's'}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
