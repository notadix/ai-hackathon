import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { CaretDown, CheckCircle, Sparkle, Warning, XCircle } from '@phosphor-icons/react'
import { fmtMin, fmtShort } from '../engine/dates'
import { reviewPlan, type Finding } from '../engine/critique'
import { headline, topicWhy } from '../engine/explain'
import { Dots } from '../components/ui'
import { useDerived } from '../lib/derived'
import { aiSecondOpinion, explainPlan, suggestSettings, type Explanation } from '../lib/assist'
import { useActivePlan, useStore } from '../store'

export default function Insights() {
  const plan = useActivePlan()!
  const { alloc, validation: v } = useDerived(plan)
  const { setPrefs, regenerate, toast } = useStore()
  const [open, setOpen] = useState<string | null>(alloc.analyses[0]?.topic.id ?? null)
  const n = alloc.analyses.length
  const findings = useMemo(() => reviewPlan(plan, alloc, v), [plan, alloc, v])
  const [ex, setEx] = useState<Explanation | null>(null)
  const [aiItems, setAiItems] = useState<Finding[] | null>(null)
  const [aiNote, setAiNote] = useState('')
  const [sugg, setSugg] = useState<Awaited<ReturnType<typeof suggestSettings>> | null>(null)
  const [busy, setBusy] = useState<'' | 'explain' | 'review' | 'settings'>('')
  const run = async (what: 'explain' | 'review' | 'settings') => {
    if (busy) return
    setBusy(what)
    try {
      if (what === 'explain') setEx(await explainPlan(plan, alloc))
      else if (what === 'settings') setSugg(await suggestSettings(plan, alloc))
      else {
        const r = await aiSecondOpinion(plan, alloc, v, findings)
        setAiItems(r.ok ? r.items : [])
        setAiNote(r.ok ? '' : r.note)
      }
    } finally {
      setBusy('')
    }
  }
  return (
    <div className="mx-auto max-w-[1300px]">
      <h1 className="headline text-[34px] md:text-[44px]">Insights</h1>
      <p className="mb-6 mt-2 max-w-[66ch] text-[15px] text-fg2">{headline(plan, alloc)}</p>

      <div className="grid gap-4 xl:grid-cols-[1.35fr_1fr]">
        <div className="flex flex-col gap-4">
        <section className="card-flat p-5 md:p-6" aria-label="The plan in plain words">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-[16px] font-medium">The plan in plain words</h2>
            <button className="btn btn-sm" onClick={() => run('explain')} disabled={!!busy}><Sparkle size={14} weight="fill" />{busy === 'explain' ? 'Writing…' : ex ? 'Write it again' : 'Explain it to me'}</button>
          </div>
          {ex ? (
            <div className="mt-3">
              <p className="max-w-[70ch] text-[14.5px] leading-relaxed">{ex.summary}</p>
              <p className="mt-2 text-[12px] text-fg3">{ex.source === 'ai' ? 'Written by AI from your plan numbers.' : 'Built-in explanation.'}{ex.note ? ` ${ex.note}` : ''} Open any topic below for its own explanation.</p>
            </div>
          ) : (
            <p className="mt-1 text-[13.5px] text-fg2">A short story of why the plan looks the way it does, using your real numbers.</p>
          )}
        </section>
        <section className="card-flat p-5 md:p-6" aria-label="Why topics were prioritised">
          <h2 className="text-[16px] font-medium">Why each topic got its time</h2>
          <p className="mb-4 mt-1 text-[13.5px] text-fg2">
            Score = 100 x importance x weakness<sup>1.25</sup> x prerequisite boost x time pressure. Open a row to see the numbers behind it.
          </p>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {alloc.analyses.map((a) => {
              const isOpen = open === a.topic.id
              return (
                <li key={a.topic.id} className="soft overflow-hidden">
                  <button className="grid w-full grid-cols-[24px_1fr_auto_20px] items-center gap-3 border-0 bg-transparent p-3.5 text-left" onClick={() => setOpen(isOpen ? null : a.topic.id)} aria-expanded={isOpen}>
                    <span className="num text-[12.5px] text-fg3">{a.rank}</span>
                    <span className="min-w-0">
                      <span className="block truncate text-[14px] font-medium">{a.topic.name}</span>
                      <span className="num text-[12px] text-fg3">{a.deferred ? 'waiting for time' : `${fmtMin(a.learn + a.practice + a.revise)} planned`}</span>
                    </span>
                    <span className="num text-[13px]">{a.score.toFixed(0)}</span>
                    <CaretDown size={14} className="text-fg3 transition-transform" style={{ transform: isOpen ? 'rotate(180deg)' : 'none' }} />
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }} className="overflow-hidden">
                        <div className="grid gap-5 border-t border-line p-4 md:grid-cols-[1fr_1.2fr]">
                          <div className="flex flex-col gap-3">
                            <Meter label="Weakness" value={a.weakness} hint={`mastery ${a.effMastery.toFixed(1)} of 5`} />
                            <Meter label="Importance" value={a.importanceN} hint={`${a.topic.importance} of 5`} />
                            <Meter label="Time pressure" value={alloc.pressure} hint={`${alloc.daysLeft} days left`} />
                            {!a.deferred && (
                              <div className="flex h-2.5 overflow-hidden rounded-full">
                                {([['learn', a.learn], ['practice', a.practice], ['revise', a.revise]] as const).map(([k, m]) => (
                                  <div key={k} className={`k-${k} kbar`} style={{ width: `${(m / Math.max(1, a.learn + a.practice + a.revise)) * 100}%` }} title={`${k} ${fmtMin(m)}`} />
                                ))}
                              </div>
                            )}
                            <div className="flex items-center gap-2 text-[12px] text-fg3">Mastery <Dots value={a.effMastery} label="Mastery" tone="var(--practice)" /></div>
                          </div>
                          <ul className="m-0 flex list-none flex-col gap-2 p-0 text-[13.5px] leading-relaxed text-fg2">
                            {ex?.source === 'ai' && ex.topics[a.topic.name] && (
                              <li className="text-fg"><Sparkle size={12} weight="fill" className="mr-1.5 inline align-[-1px]" />{ex.topics[a.topic.name]}</li>
                            )}
                            {topicWhy(a, n, alloc).map((t, i) => (
                              <li key={i}>{t}</li>
                            ))}
                          </ul>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </li>
              )
            })}
          </ul>
        </section>
        </div>

        <div className="flex flex-col gap-4">
          <section className="card-flat p-5 md:p-6" aria-label="Plan review">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-[16px] font-medium">Plan review</h2>
              <button className="btn btn-sm" onClick={() => run('review')} disabled={!!busy}><Sparkle size={14} weight="fill" />{busy === 'review' ? 'Thinking…' : 'AI second opinion'}</button>
            </div>
            <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
              {[...findings, ...(aiItems ?? [])].map((f, i) => (
                <li key={i} className="flex gap-2.5 text-[13.5px] leading-snug">
                  {f.level === 'warn' ? <Warning size={18} weight="fill" style={{ color: 'var(--revise)' }} className="mt-px shrink-0" /> : <CheckCircle size={18} weight="fill" style={{ color: 'var(--fg-3)' }} className="mt-px shrink-0" />}
                  <span>{f.text}{aiItems && i >= findings.length && <span className="chip ml-2" style={{ height: 18 }}>AI</span>}</span>
                </li>
              ))}
            </ul>
            {aiNote && <p className="mt-3 text-[12px] text-fg3">{aiNote}</p>}
            <div className="mt-4 border-t border-line pt-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-[13.5px] font-medium">Planner settings</p>
                <button className="btn btn-sm" onClick={() => run('settings')} disabled={!!busy}>{busy === 'settings' ? 'Checking…' : 'Suggest settings'}</button>
              </div>
              {sugg && (
                <div className="soft mt-3 p-3.5 text-[13.5px]">
                  <p>{sugg.reason}</p>
                  <p className="num mt-2 text-[12.5px] text-fg3">
                    Sessions up to {sugg.prefs.maxSession} min · {sugg.prefs.bufferPct}% buffer · mocks {sugg.prefs.mocks ? 'on' : 'off'}
                    {sugg.source === 'ai' ? ' · AI' : ' · built-in'}
                  </p>
                  {sugg.changed ? (
                    <button
                      className="btn btn-primary btn-sm mt-3"
                      onClick={() => {
                        setPrefs(plan.id, sugg.prefs)
                        regenerate(plan.id)
                        toast('Settings applied and plan rebuilt', 'ok', { label: 'Undo', run: useStore.getState().undo })
                        setSugg(null)
                      }}
                    >
                      Apply and rebuild
                    </button>
                  ) : (
                    <p className="mt-2 text-[12.5px] text-fg3">No change needed.</p>
                  )}
                </div>
              )}
            </div>
          </section>
          <section className="card-flat p-5 md:p-6" aria-label="Availability check">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-[16px] font-medium">Availability check</h2>
              <span className="chip" style={{ color: v.ok ? 'var(--ok)' : 'var(--danger)' }}>{v.ok ? 'Passing' : 'Failing'}</span>
            </div>
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {v.checks.map((c) => (
                <li key={c.id} className="flex gap-3">
                  {c.pass ? <CheckCircle size={20} weight="fill" style={{ color: 'var(--ok)' }} className="mt-0.5 shrink-0" /> : <XCircle size={20} weight="fill" style={{ color: 'var(--danger)' }} className="mt-0.5 shrink-0" />}
                  <div>
                    <p className="text-[13.5px] font-medium">{c.label}</p>
                    <p className="text-[12.5px] text-fg3">{c.detail}</p>
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-5">
              <p className="mb-2 text-[12px] text-fg3">Hours per week, planned against available</p>
              <div className="flex items-end gap-1.5" style={{ height: 80 }}>
                {v.weeks.map((w) => {
                  const max = Math.max(...v.weeks.map((x) => x.capacity), 1)
                  return (
                    <div key={w.start} className="relative flex-1" style={{ height: '100%' }} title={`Week of ${fmtShort(w.start)}: ${fmtMin(w.scheduled)} of ${fmtMin(w.capacity)}`}>
                      <div className="absolute inset-x-0 bottom-0 rounded-md bg-surface3" style={{ height: `${(w.capacity / max) * 100}%` }} />
                      <div className="absolute inset-x-0 bottom-0 rounded-md" style={{ height: `${(w.scheduled / max) * 100}%`, background: w.ok ? 'var(--fg)' : 'var(--danger)' }} />
                    </div>
                  )
                })}
              </div>
            </div>
          </section>

        </div>
      </div>
    </div>
  )
}

function Meter({ label, value, hint }: { label: string; value: number; hint: string }) {
  return (
    <div>
      <div className="mb-1 flex justify-between text-[12.5px]">
        <span>{label}</span>
        <span className="num text-fg3">{hint}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-surface3">
        <motion.div className="h-full rounded-full bg-tint" initial={{ width: 0 }} animate={{ width: `${Math.min(100, value * 100)}%` }} transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }} />
      </div>
    </div>
  )
}
