import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowCounterClockwise, CalendarPlus, Copy, DownloadSimple, Plus, SignOut, Sparkle, Trash, X } from '@phosphor-icons/react'
import { ColorPicker, HoursEditor, Select, Slider, Stepper, Switch } from '../components/controls'
import { Segmented } from '../components/ui'
import { addDays, fmtDay, fmtHours } from '../engine/dates'
import { prefsOf, uid } from '../engine/scheduler'
import { KINDS, KIND_DEFAULT_COLOR, KIND_LABEL, type CustomKind, type GoalType, type Kind } from '../engine/types'
import { api } from '../lib/api'
import { ACCENTS, heatBg } from '../lib/appearance'
import { exportICS, exportJSON } from '../lib/export'
import { colorOf, labelOf } from '../lib/kinds'
import { getAiConfig, setAiConfig, suggestTopics, type AiConfig } from '../lib/suggest'
import { useActivePlan, useStore } from '../store'

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="card-flat p-5 md:p-7">
      <h2 className="text-[17px] font-medium">{title}</h2>
      {hint && <p className="mt-1 max-w-[62ch] text-[13.5px] text-fg2">{hint}</p>}
      <div className="mt-6">{children}</div>
    </section>
  )
}

function Field({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-[13px] font-medium text-fg2">{label}</label>
      {children}
    </div>
  )
}

const GOAL_TYPES: { value: GoalType; label: string }[] = [
  { value: 'exam', label: 'Exam' },
  { value: 'interview', label: 'Interview' },
  { value: 'certification', label: 'Certification' },
  { value: 'deadline', label: 'Project deadline' },
  { value: 'skill', label: 'Skill' },
]

const PROVIDERS: { value: AiConfig['provider']; label: string; hint: string; url: string }[] = [
  { value: 'anthropic', label: 'Claude (Haiku, lowest cost)', hint: 'Paid. Fast and cheap with Haiku.', url: 'console.anthropic.com' },
  { value: 'gemini', label: 'Google Gemini (free tier)', hint: 'Free key from Google AI Studio, no card.', url: 'aistudio.google.com/apikey' },
  { value: 'groq', label: 'Groq (free tier)', hint: 'Free key, very fast open models.', url: 'console.groq.com/keys' },
  { value: 'openrouter', label: 'OpenRouter (free models)', hint: 'Free models, small daily limit.', url: 'openrouter.ai/keys' },
]

export default function Settings() {
  const plan = useActivePlan()!
  const nav = useNavigate()
  const s = useStore()
  const { patch, setWeekly, setOverride, setKind, setPrefs, toast } = s
  const prefs = prefsOf(plan)
  const [od, setOd] = useState(addDays(plan.today, 1))
  const [oh, setOh] = useState(0)
  const [confirmDel, setConfirmDel] = useState(false)
  const [pw, setPw] = useState({ current: '', next: '' })
  const [pwBusy, setPwBusy] = useState(false)
  const [delPw, setDelPw] = useState('')
  const [danger, setDanger] = useState(false)

  const weeklyTotal = plan.weekly.reduce((a, b) => a + b, 0)
  const overrides = Object.entries(plan.overrides).sort(([a], [b]) => a.localeCompare(b))
  const custom = plan.customKinds ?? []
  const setCustom = (next: CustomKind[]) => s.setCustomKinds(plan.id, next)

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault()
    setPwBusy(true)
    try {
      await api.changePassword(pw.current, pw.next)
      setPw({ current: '', next: '' })
      toast('Password changed', 'ok')
    } catch (err) {
      toast((err as Error).message, 'error')
    } finally {
      setPwBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-[920px]">
      <h1 className="headline text-[34px] md:text-[44px]">Settings</h1>
      <p className="mb-8 mt-2 max-w-[60ch] text-[15px] text-fg2">Plan settings belong to the plan you have open. Appearance and AI belong to you. Change hours or session types, then regenerate to apply.</p>

      <div className="flex flex-col gap-5">
        <Section title="Plan and goal" hint="Rename the plan, say what kind of goal it is, or move the date. Moving the date changes how much time you have.">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Name" id="p-name">
              <input id="p-name" className="input" value={plan.name} maxLength={80} onChange={(e) => patch(plan.id, (p) => { p.name = e.target.value }, false)} />
            </Field>
            <Field label="Start planning from" id="p-start">
              <input id="p-start" type="date" className="input" value={plan.start} max={addDays(plan.examDate, -1)} onChange={(e) => e.target.value && patch(plan.id, (p) => { p.start = e.target.value; if (p.today < e.target.value) p.today = e.target.value })} />
            </Field>
            <Field label="Exam or deadline" id="p-exam">
              <input id="p-exam" type="date" className="input" value={plan.examDate} min={addDays(plan.start, 1)} onChange={(e) => e.target.value && patch(plan.id, (p) => { p.examDate = e.target.value; if (p.today >= e.target.value) p.today = addDays(e.target.value, -1) < p.start ? p.start : addDays(e.target.value, -1) })} />
            </Field>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <Field label="Kind of goal" id="g-type">
              <Select id="g-type" label="Kind of goal" value={plan.goal?.type ?? 'exam'} onChange={(v) => patch(plan.id, (p) => { p.goal = { ...(p.goal ?? { type: 'exam' }), type: v as GoalType } }, false)} options={GOAL_TYPES} />
            </Field>
            <Field label="Target" id="g-target">
              <input id="g-target" className="input" value={plan.goal?.target ?? ''} maxLength={80} placeholder="A grade, score or outcome" onChange={(e) => patch(plan.id, (p) => { p.goal = { ...(p.goal ?? { type: 'exam' }), target: e.target.value } }, false)} />
            </Field>
            <Field label="Notes" id="g-notes">
              <input id="g-notes" className="input" value={plan.goal?.notes ?? ''} maxLength={200} placeholder="Anything to remember" onChange={(e) => patch(plan.id, (p) => { p.goal = { ...(p.goal ?? { type: 'exam' }), notes: e.target.value } }, false)} />
            </Field>
          </div>
          <div className="mt-6 flex flex-wrap gap-2">
            <button className="btn btn-sm" onClick={() => nav('/setup')}><Plus size={15} />New goal</button>
            <button className="btn btn-sm" onClick={() => (s.duplicatePlan(plan.id), toast('Plan duplicated', 'ok'))}><Copy size={15} />Duplicate</button>
            <button className="btn btn-sm" onClick={() => exportICS(plan)}><CalendarPlus size={15} />Export calendar</button>
            <button className="btn btn-sm" onClick={() => exportJSON(plan)}><DownloadSimple size={15} />Export data</button>
            {!confirmDel ? (
              <button className="btn btn-ghost btn-sm" onClick={() => setConfirmDel(true)}><Trash size={15} />Delete plan</button>
            ) : (
              <span className="inline-flex items-center gap-2">
                <button className="btn btn-sm" style={{ color: 'var(--danger)', borderColor: 'color-mix(in oklab, var(--danger) 50%, transparent)' }} onClick={() => { s.deletePlan(plan.id); nav('/app') }}>Yes, delete it</button>
                <button className="btn btn-ghost btn-sm" onClick={() => setConfirmDel(false)}>Keep</button>
              </span>
            )}
          </div>
        </Section>

        <Section title="Time available" hint={`Drag a bar, or focus it and use the arrow keys. The plan never schedules more than this on any day. You have ${fmtHours(weeklyTotal * 60)} a week.`}>
          <HoursEditor weekly={plan.weekly} onChange={(i, h) => setWeekly(plan.id, i, h)} />
          <div className="mt-8 border-t border-line pt-6">
            <h3 className="text-[14.5px] font-medium">Specific dates</h3>
            <p className="mb-4 mt-1 text-[13px] text-fg2">A trip, a free Saturday, an exam in another subject. These beat the weekly hours. You can also click any day in the Planner or Calendar.</p>
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Date" id="o-date">
                <input id="o-date" type="date" className="input" style={{ width: 170 }} value={od} min={plan.today} max={addDays(plan.examDate, -1)} onChange={(e) => setOd(e.target.value)} />
              </Field>
              <div className="flex flex-col gap-2">
                <span className="text-[13px] font-medium text-fg2">Hours</span>
                <Stepper label="hours on that date" value={oh} onChange={setOh} max={16} />
              </div>
              <button className="btn btn-sm h-[42px]" onClick={() => { setOverride(plan.id, od, oh); toast(`${fmtDay(od)} set to ${oh} hours`, 'ok') }} disabled={!od}><Plus size={15} />Set</button>
            </div>
            {overrides.length > 0 && (
              <ul className="m-0 mt-5 flex list-none flex-wrap gap-2 p-0">
                {overrides.map(([d, h]) => (
                  <li key={d} className="chip" style={{ height: 32, paddingRight: 6 }}>
                    <span className="num">{fmtDay(d)}</span>
                    <span className="num text-fg">{h}h</span>
                    <button className="icon-btn" style={{ width: 22, height: 22 }} aria-label={`Remove override for ${fmtDay(d)}`} onClick={() => setOverride(plan.id, d, null)}><X size={12} /></button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Section>

        <Section title="Session types" hint="Rename the four built-in types and recolour them, or add your own, like Past paper or Flashcards. A custom type takes a share of one built-in type's sessions when you regenerate, and you can add it by hand anywhere.">
          <ul className="m-0 flex list-none flex-col gap-5 p-0">
            {KINDS.map((k) => (
              <KindRow key={k} kind={k} plan={plan} onChange={(st) => setKind(plan.id, k, st)} />
            ))}
          </ul>

          <div className="mt-8 border-t border-line pt-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h3 className="text-[14.5px] font-medium">Your own types</h3>
              <button className="btn btn-sm" disabled={custom.length >= 8} onClick={() => setCustom([...custom, { id: 'c' + uid().slice(0, 7), label: 'Past paper', color: ['#b69cff', '#5fd3e6', '#ff9b5e', '#c4d96b', '#f08bd2'][custom.length % 5], base: 'practice', share: 30 }])}>
                <Plus size={15} />Add a type
              </button>
            </div>
            {custom.length === 0 ? (
              <p className="text-[13.5px] text-fg2">None yet. Add one and choose how much of your practice, learning or revision time it should cover.</p>
            ) : (
              <ul className="m-0 flex list-none flex-col gap-6 p-0">
                {custom.map((c) => {
                  const upd = (patchK: Partial<CustomKind>) => setCustom(custom.map((x) => (x.id === c.id ? { ...x, ...patchK } : x)))
                  return (
                    <li key={c.id} className="soft flex flex-col gap-4 p-4">
                      <div className="grid gap-4 md:grid-cols-[1fr_1fr_auto] md:items-end">
                        <Field label="Name" id={`ck-${c.id}`}>
                          <input id={`ck-${c.id}`} className="input" value={c.label} maxLength={24} onChange={(e) => upd({ label: e.target.value })} />
                        </Field>
                        <Field label="Counts as" id={`cb-${c.id}`}>
                          <Select id={`cb-${c.id}`} label="Counts as" value={c.base} onChange={(v) => upd({ base: v as CustomKind['base'] })} options={[{ value: 'learn', label: `${labelOf(plan, 'learn')} time` }, { value: 'practice', label: `${labelOf(plan, 'practice')} time` }, { value: 'revise', label: `${labelOf(plan, 'revise')} time` }]} />
                        </Field>
                        <button className="icon-btn" aria-label={`Remove ${c.label}`} onClick={() => setCustom(custom.filter((x) => x.id !== c.id))}><Trash size={16} /></button>
                      </div>
                      <ColorPicker label={`${c.label} colour`} value={c.color} onChange={(color) => upd({ color })} />
                      <div>
                        <div className="mb-1 flex justify-between text-[13px]"><span className="text-fg2">Share of {labelOf(plan, c.base).toLowerCase()} sessions</span><span className="num">{c.share}%</span></div>
                        <Slider id={`cs-${c.id}`} label={`${c.label} share`} value={c.share} min={0} max={100} step={5} onChange={(v) => upd({ share: v })} />
                        <p className="mt-1 text-[12px] text-fg3">At 0% the type is only used when you add sessions yourself. Regenerate to apply.</p>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </Section>

        <Section title="How the planner behaves">
          <div className="grid gap-6 sm:grid-cols-2">
            <Field label="Longest single session" id="pf-max">
              <Select id="pf-max" label="Longest single session" value={prefs.maxSession} onChange={(v) => setPrefs(plan.id, { maxSession: Number(v) })} options={[30, 45, 60, 90, 120].map((m) => ({ value: m, label: `${m} minutes` }))} />
            </Field>
            <Field label="Time left unscheduled" id="pf-buf">
              <Select id="pf-buf" label="Time left unscheduled" value={prefs.bufferPct} onChange={(v) => setPrefs(plan.id, { bufferPct: Number(v) })} options={[0, 5, 8, 12, 15, 20].map((m) => ({ value: m, label: m === 0 ? 'None' : `${m}% as a buffer` }))} />
            </Field>
            <div className="flex items-center justify-between gap-6 rounded-2xl border border-line bg-surface2 p-4 sm:col-span-2">
              <div>
                <p className="text-[14px] font-medium">Timed mock tests</p>
                <p className="text-[13px] text-fg2">Reserve a few full length tests close to the exam.</p>
              </div>
              <Switch label="Timed mock tests" checked={prefs.mocks} onChange={(v) => setPrefs(plan.id, { mocks: v })} />
            </div>
          </div>
        </Section>

        <AppearanceSection />
        <AiSection />

        <Section title="Account">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-[14.5px] font-medium">{s.user ? s.user.name : 'Guest'}</p>
              <p className="text-[13px] text-fg2">{s.user ? s.user.email : 'Plans are kept on this device only. Create an account to save them.'}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button className="btn btn-sm" onClick={async () => { if (s.user) await s.signOut(); nav(s.user ? '/' : '/login?mode=signup') }}>
                <SignOut size={15} />{s.user ? 'Log out' : 'Create account'}
              </button>
              {s.plans.some((p) => p.sample) ? (
                <button className="btn btn-ghost btn-sm" onClick={() => (s.removeSamples(), toast('Sample students removed', 'ok'))}><Trash size={15} />Remove sample students</button>
              ) : (
                <button className="btn btn-ghost btn-sm" onClick={() => (s.addSamples(), toast('Three sample students added', 'ok'))}><ArrowCounterClockwise size={15} />Add the sample students</button>
              )}
            </div>
          </div>

          <div className="mt-6 md:hidden">
            <p className="mb-2 text-[13px] font-medium text-fg2">Switch plan</p>
            <div className="flex flex-wrap gap-2">
              {s.plans.map((p) => (
                <button key={p.id} className="chip" aria-pressed={p.id === plan.id} style={p.id === plan.id ? { background: 'var(--tint)', color: 'var(--on-tint)' } : undefined} onClick={() => s.setActive(p.id)}>{p.name}</button>
              ))}
            </div>
          </div>

          {s.user && (
            <>
              <form className="mt-8 grid gap-3 border-t border-line pt-6 sm:grid-cols-[1fr_1fr_auto] sm:items-end" onSubmit={changePassword}>
                <Field label="Current password" id="pw-cur"><input id="pw-cur" className="input" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></Field>
                <Field label="New password" id="pw-new"><input id="pw-new" className="input" type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></Field>
                <button className="btn btn-sm h-[42px]" type="submit" disabled={pwBusy || pw.next.length < 8 || !pw.current}>Change password</button>
              </form>
              <div className="mt-6 border-t border-line pt-6">
                {!danger ? (
                  <button className="btn btn-ghost btn-sm" onClick={() => setDanger(true)}><Trash size={15} />Delete my account</button>
                ) : (
                  <form className="flex flex-wrap items-end gap-3" onSubmit={async (e) => { e.preventDefault(); try { await s.deleteAccount(delPw); nav('/') } catch (err) { toast((err as Error).message, 'error') } }}>
                    <Field label="Enter your password to delete everything" id="del-pw"><input id="del-pw" className="input" type="password" style={{ width: 260 }} value={delPw} onChange={(e) => setDelPw(e.target.value)} /></Field>
                    <button className="btn btn-sm h-[42px]" type="submit" style={{ color: 'var(--danger)', borderColor: 'color-mix(in oklab, var(--danger) 50%, transparent)' }} disabled={!delPw}>Delete account and plans</button>
                    <button className="btn btn-ghost btn-sm h-[42px]" type="button" onClick={() => setDanger(false)}>Cancel</button>
                  </form>
                )}
              </div>
            </>
          )}
        </Section>
      </div>
    </div>
  )
}

function KindRow({ kind, plan, onChange }: { kind: Kind; plan: NonNullable<ReturnType<typeof useActivePlan>>; onChange: (s: { label?: string; color?: string } | null) => void }) {
  const label = plan.kinds?.[kind]?.label ?? ''
  const color = colorOf(plan, kind)
  const custom = !!plan.kinds?.[kind]
  return (
    <li className="grid gap-4 md:grid-cols-[180px_1fr_auto] md:items-center">
      <div className="flex flex-col gap-2">
        <span className="text-[12px] text-fg3">{KIND_LABEL[kind]}</span>
        <input aria-label={`Name for ${KIND_LABEL[kind]}`} className="input" placeholder={KIND_LABEL[kind]} value={label} maxLength={20} onChange={(e) => onChange({ label: e.target.value })} />
      </div>
      <ColorPicker label={`${labelOf(plan, kind)} colour`} value={color} onChange={(c) => onChange({ color: c })} />
      <div className="flex items-center gap-3">
        <span className="chip" style={{ background: `color-mix(in oklab, var(--${kind}) 16%, var(--surface))`, borderColor: `color-mix(in oklab, var(--${kind}) 40%, transparent)`, color: `var(--${kind})` }}>{labelOf(plan, kind)}</span>
        <button className="icon-btn" aria-label={`Reset ${KIND_LABEL[kind]}`} disabled={!custom} onClick={() => onChange(null)} style={{ opacity: custom ? 1 : 0.35 }} title={`Reset to ${KIND_DEFAULT_COLOR[kind]}`}><ArrowCounterClockwise size={16} /></button>
      </div>
    </li>
  )
}

function AppearanceSection() {
  const { themeMode, accentOn, accent, density, weekStart, setAppearance } = useStore()
  return (
    <Section title="Appearance" hint="Dark is the default. The accent option is off by default: turn it on to colour the study map, progress bars and buttons in a shade of your choice. Everything stays readable whichever colour you pick.">
      <div className="flex flex-col gap-7">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[14px] font-medium">Theme</p>
            <p className="text-[13px] text-fg2">System follows your device.</p>
          </div>
          <Segmented id="theme-mode" value={themeMode} onChange={(v) => setAppearance({ themeMode: v })} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }, { value: 'system', label: 'System' }]} />
        </div>

        <div className="rounded-2xl border border-line bg-surface2 p-4 md:p-5">
          <div className="flex items-center justify-between gap-6">
            <div>
              <p className="text-[14px] font-medium">Colour the whole app with an accent</p>
              <p className="text-[13px] text-fg2">The darker the shade, the more you studied. It also tints buttons, rings, sliders and bars.</p>
            </div>
            <Switch label="Colour the whole app with an accent" checked={accentOn} onChange={(v) => setAppearance({ accentOn: v })} />
          </div>
          {accentOn && (
            <div className="mt-5 flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Accent colour">
                {ACCENTS.map((c) => (
                  <button key={c} type="button" aria-label={`Accent ${c}`} aria-pressed={accent.toLowerCase() === c} onClick={() => setAppearance({ accent: c })} className="h-8 w-8 rounded-full border-0 p-0" style={{ background: c, boxShadow: accent.toLowerCase() === c ? `0 0 0 2px var(--surface-2), 0 0 0 4px ${c}` : 'inset 0 0 0 1px rgb(0 0 0 / .18)' }} />
                ))}
                <label className="relative grid h-8 w-8 cursor-pointer place-items-center overflow-hidden rounded-full border border-dashed border-line2 text-fg3" title="Pick any colour">
                  <Plus size={13} />
                  <input type="color" value={accent} onChange={(e) => setAppearance({ accent: e.target.value })} aria-label="Custom accent colour" className="absolute inset-0 h-full w-full opacity-0" />
                </label>
              </div>
              <div className="flex items-center gap-2 text-[12px] text-fg3" aria-label="Preview of the study map shades">
                Less
                {[0, 0.2, 0.4, 0.6, 0.8, 1].map((l) => <span key={l} className="h-5 w-8 rounded-md" style={{ background: heatBg(l) }} />)}
                More
              </div>
              <div className="flex flex-wrap gap-2">
                <button className="btn btn-primary btn-sm">Primary button</button>
                <span className="chip" style={{ background: 'var(--tint)', color: 'var(--on-tint)', borderColor: 'transparent' }}>Selected</span>
              </div>
            </div>
          )}
        </div>

        <div className="grid gap-6 sm:grid-cols-2">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-[14px] font-medium">Density</p>
              <p className="text-[13px] text-fg2">Compact fits more on screen.</p>
            </div>
            <Segmented id="density" value={density} onChange={(v) => setAppearance({ density: v })} options={[{ value: 'comfortable', label: 'Roomy' }, { value: 'compact', label: 'Compact' }]} />
          </div>
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-[14px] font-medium">Week starts on</p>
              <p className="text-[13px] text-fg2">For the planner and calendar.</p>
            </div>
            <Segmented id="week-start" value={weekStart} onChange={(v) => setAppearance({ weekStart: v })} options={[{ value: 'mon', label: 'Monday' }, { value: 'sun', label: 'Sunday' }]} />
          </div>
        </div>
      </div>
    </Section>
  )
}

function AiSection() {
  const { toast } = useStore()
  const [server, setServer] = useState<{ provider: string | null; model?: string } | null>(null)
  const saved = getAiConfig()
  const [provider, setProvider] = useState<AiConfig['provider']>(saved?.provider ?? 'anthropic')
  const [key, setKey] = useState(saved?.key ?? '')
  const [model, setModel] = useState(saved?.model ?? '')
  const [testing, setTesting] = useState(false)
  const info = PROVIDERS.find((p) => p.value === provider)!

  useEffect(() => {
    api.aiStatus().then(setServer).catch(() => setServer({ provider: null }))
  }, [])

  const save = () => {
    setAiConfig(key.trim() ? { provider, key: key.trim(), model: model.trim() || undefined } : null)
    toast(key.trim() ? 'Key saved on this device only' : 'Key removed', 'ok')
  }
  const test = async () => {
    setAiConfig(key.trim() ? { provider, key: key.trim(), model: model.trim() || undefined } : null)
    setTesting(true)
    try {
      const r = await suggestTopics({ goal: 'Introduction to Python programming', existing: [], count: 3 })
      toast(r.source === 'ai' ? `The AI answered with ${r.topics.length} topics. It works.` : (r.note ?? 'Using the built-in suggestions.'), r.source === 'ai' ? 'ok' : 'info')
    } finally {
      setTesting(false)
    }
  }

  return (
    <Section title="AI topic suggestions" hint="Cadence suggests topics for any goal with built-in knowledge, no key needed. Add an AI key for more specific, up-to-date suggestions. If the AI is unavailable, the built-in suggestions take over automatically.">
      <div className="flex flex-col gap-5">
        <div className="soft flex items-center gap-3 p-4">
          <Sparkle size={20} weight="fill" />
          <p className="text-[13.5px]">
            {server?.provider ? `This server has a shared AI (${server.provider}). You can use it when logged in, or add your own key below.` : 'No shared AI on this server. Built-in suggestions work without a key.'}
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Provider" id="ai-provider">
            <Select id="ai-provider" label="AI provider" value={provider} onChange={(v) => setProvider(v as AiConfig['provider'])} options={PROVIDERS.map((p) => ({ value: p.value, label: p.label }))} />
          </Field>
          <Field label="API key" id="ai-key">
            <input id="ai-key" className="input" type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} placeholder="Paste a key" />
          </Field>
        </div>
        <p className="text-[12.5px] text-fg3">{info.hint} Get a key at {info.url}. Your key stays in this browser and is sent only with your own requests. It is never saved on the server.</p>
        {provider !== 'anthropic' && (
          <Field label="Model (optional)" id="ai-model">
            <input id="ai-model" className="input" value={model} onChange={(e) => setModel(e.target.value)} placeholder="Leave empty for the recommended model" />
          </Field>
        )}
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-primary btn-sm" onClick={save}>Save key</button>
          <button className="btn btn-sm" onClick={test} disabled={testing}>{testing ? 'Testing' : 'Test it'}</button>
          {saved && <button className="btn btn-ghost btn-sm" onClick={() => { setKey(''); setAiConfig(null); toast('Key removed', 'ok') }}>Remove key</button>}
        </div>
      </div>
    </Section>
  )
}
