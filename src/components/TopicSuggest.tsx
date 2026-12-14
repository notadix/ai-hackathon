import { useState } from 'react'
import { Sparkle } from '@phosphor-icons/react'
import type { Topic } from '../engine/types'
import { suggestTopics, toTopics, type SuggestResult } from '../lib/suggest'
import { Dots } from './ui'

/** Asks for topic ideas from a short description of the goal. Uses the AI key if one is set, built-in knowledge otherwise. */
export default function TopicSuggest({ initialGoal, topics, goalType, onAdd }: { initialGoal: string; topics: Topic[]; goalType?: string; onAdd: (t: Topic[]) => void }) {
  const [goal, setGoal] = useState(initialGoal)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<SuggestResult | null>(null)
  const [picked, setPicked] = useState<Set<number>>(new Set())

  const run = async () => {
    if (!goal.trim()) return
    setBusy(true)
    try {
      const r = await suggestTopics({ goal: goal.trim(), existing: topics.map((t) => t.name), count: 10, type: goalType })
      setResult(r)
      setPicked(new Set(r.topics.map((_, i) => i)))
    } finally {
      setBusy(false)
    }
  }

  const add = () => {
    if (!result) return
    onAdd(toTopics(result.topics.filter((_, i) => picked.has(i)), topics))
    setResult(null)
  }

  return (
    <section className="card-flat p-5 md:p-6" aria-label="Suggest topics">
      <div className="mb-1 flex items-center gap-2">
        <Sparkle size={18} weight="fill" />
        <h2 className="text-[15px] font-medium">Suggest topics</h2>
        {result && <span className="chip" style={{ height: 22 }}>{result.source === 'ai' ? 'AI' : 'Built in'}</span>}
      </div>
      <p className="mb-4 text-[13.5px] text-fg2">Describe what you are preparing for. The more specific, the better the topics.</p>
      <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(e) => (e.preventDefault(), run())}>
        <label className="sr-only" htmlFor="suggest-goal">What are you preparing for</label>
        <input id="suggest-goal" className="input" value={goal} maxLength={200} onChange={(e) => setGoal(e.target.value)} placeholder="For example: second year organic chemistry final" />
        <button className="btn btn-primary" type="submit" disabled={busy || !goal.trim()}>{busy ? 'Thinking' : result ? 'Suggest again' : 'Suggest'}</button>
      </form>

      {busy && (
        <div className="mt-4 flex flex-wrap gap-2" aria-busy="true">
          {Array.from({ length: 6 }, (_, i) => <div key={i} className="skeleton h-9 w-40" />)}
        </div>
      )}

      {result && !busy && (
        <div className="mt-4">
          {result.note && <p className="mb-3 text-[12.5px] text-fg3">{result.note}</p>}
          {result.topics.length === 0 ? (
            <p className="text-[13.5px] text-fg2">Nothing new to suggest. You already cover what comes to mind.</p>
          ) : (
            <>
              <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
                {result.topics.map((t, i) => {
                  const on = picked.has(i)
                  return (
                    <li key={t.name}>
                      <button
                        type="button"
                        aria-pressed={on}
                        onClick={() => setPicked((p) => { const n = new Set(p); if (n.has(i)) n.delete(i); else n.add(i); return n })}
                        className="flex items-center gap-3 rounded-2xl border px-3.5 py-2 text-left text-[13.5px]"
                        style={on ? { background: 'var(--surface-3)', borderColor: 'var(--line-2)' } : { background: 'transparent', borderColor: 'var(--line)', opacity: 0.6 }}
                      >
                        <span className="font-medium">{t.name}</span>
                        <Dots value={t.importance} label={`${t.name} importance`} tone="var(--fg-2)" cell={14} />
                      </button>
                    </li>
                  )
                })}
              </ul>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button className="btn btn-primary btn-sm" onClick={add} disabled={picked.size === 0}>Add {picked.size} topic{picked.size === 1 ? '' : 's'}</button>
                <button className="btn btn-ghost btn-sm" onClick={() => setPicked(picked.size === result.topics.length ? new Set() : new Set(result.topics.map((_, i) => i)))}>{picked.size === result.topics.length ? 'Select none' : 'Select all'}</button>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  )
}
