import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowLeft, ArrowRight, Check } from '@phosphor-icons/react'
import { HoursEditor, Select, Switch } from '../components/controls'
import TopicEditor from '../components/TopicEditor'
import TopicSuggest from '../components/TopicSuggest'
import { Dots, Logo, Orbs, Segmented } from '../components/ui'
import { ACCENTS, heatBg } from '../lib/appearance'
import { addDays, fmtHours, fmtLong, range, todayISO, dow } from '../engine/dates'
import { idealOf } from '../engine/scheduler'
import { CATEGORY_LABEL, type Category } from '../engine/catalog'
import { ALL_TEMPLATES, blankPlan, getTemplate, topicsFrom } from '../engine/templates'
import type { GoalType, PlanPrefs, Topic } from '../engine/types'
import { newTopic, useStore } from '../store'

const LABELS = { look: 'Look', goal: 'Goal', time: 'Time', topics: 'Topics' } as const
type Stage = keyof typeof LABELS

const GOALS: { id: GoalType; label: string; date: string; hint: string }[] = [
  { id: 'exam', label: 'Exam', date: 'Exam date', hint: 'A test on a fixed day' },
  { id: 'interview', label: 'Interview', date: 'Interview date', hint: 'Practice that peaks on the day' },
  { id: 'certification', label: 'Certification', date: 'Exam date', hint: 'A professional qualification' },
  { id: 'deadline', label: 'Project deadline', date: 'Deadline', hint: 'Work that must be done by a date' },
  { id: 'skill', label: 'Skill', date: 'Target date', hint: 'Getting good at something by a date' },
]

const DEFAULT_PREFS: Record<GoalType, Partial<PlanPrefs>> = {
  exam: { mocks: true, maxSession: 60 },
  certification: { mocks: true, maxSession: 90 },
  interview: { mocks: true, maxSession: 60 },
  deadline: { mocks: false, maxSession: 90 },
  skill: { mocks: false, maxSession: 60 },
}

export default function Setup() {
  const nav = useNavigate()
  const { addPlan, toast, plans, user, addSamples, onboarded, setOnboarded, themeMode, accentOn, accent, setAppearance } = useStore()
  const first = plans.length === 0
  const firstRun = first && !onboarded
  const stages: Stage[] = firstRun ? ['look', 'goal', 'time', 'topics'] : ['goal', 'time', 'topics']
  const now = todayISO()
  const [step, setStep] = useState(0)
  const stage = stages[Math.min(step, stages.length - 1)]
  const [templateId, setTemplateId] = useState('custom')
  const [category, setCategory] = useState<Category | 'all'>('all')
  const [goalTitle, setGoalTitle] = useState('')
  const [goalType, setGoalType] = useState<GoalType>('exam')
  const [target, setTarget] = useState('')
  const [notes, setNotes] = useState('')
  const [name, setName] = useState('')
  const [start, setStart] = useState(now)
  const [exam, setExam] = useState(addDays(now, 28))
  const [weekly, setWeekly] = useState<number[]>(getTemplate('custom').weekly)
  const [prefs, setPrefs] = useState<Partial<PlanPrefs>>(DEFAULT_PREFS.exam)
  const [topics, setTopics] = useState<Topic[]>(() => topicsFrom(getTemplate('custom').topics))
  const [level, setLevel] = useState(3)

  const goalInfo = GOALS.find((g) => g.id === goalType)!
  const planName = name.trim() || goalTitle.trim() || getTemplate(templateId).name

  const pick = (id: string) => {
    const t = getTemplate(id)
    setTemplateId(id)
    setWeekly(t.weekly)
    setTopics(id === 'custom' ? [] : topicsFrom(t.topics))
    setGoalType(t.goal)
    setPrefs(DEFAULT_PREFS[t.goal])
    if (!goalTitle.trim() && id !== 'custom') setGoalTitle(t.name)
  }

  const chooseGoal = (g: GoalType) => {
    setGoalType(g)
    setPrefs(DEFAULT_PREFS[g])
  }

  const stats = useMemo(() => {
    const days = start < exam ? range(start, addDays(exam, -1)) : []
    const avail = days.reduce((a, x) => a + Math.floor(weekly[dow(x)] * 4) * 15, 0)
    const need = topics.reduce((a, t) => a + idealOf(t.importance, t.mastery), 0)
    return { days: days.length, avail, need }
  }, [start, exam, weekly, topics])

  const validBy: Record<Stage, boolean> = { look: true, goal: goalTitle.trim().length > 0 || templateId !== 'custom', time: stats.days >= 2 && weekly.some((h) => h > 0), topics: topics.length > 0 && topics.every((t) => t.name.trim()) }
  const weeklyTotal = weekly.reduce((a, b) => a + b, 0)
  const shown = ALL_TEMPLATES.filter((t) => category === 'all' || t.category === category)
  const categories = [...new Set(ALL_TEMPLATES.map((t) => t.category))]

  const build = () => {
    const plan = blankPlan({
      name: planName,
      subtitle: `${goalInfo.label}, ${fmtLong(exam).split(', ')[1]}`,
      templateId,
      today: start,
      examDate: exam,
      weekly,
      topics,
      goal: goalType,
      goalTarget: target.trim() || undefined,
      goalNotes: notes.trim() || undefined,
      prefs,
    })
    addPlan(plan)
    toast('Your plan is ready. Every session has a reason you can open.', 'ok')
    nav('/app')
  }

  return (
    <div className="relative min-h-[100dvh] overflow-hidden">
      <Orbs />
      <div className="relative z-10 mx-auto flex max-w-[1100px] flex-col px-5 py-6 md:px-8">
        <div className="mb-8 flex items-center justify-between">
          <Link to={first ? '/' : '/app'} className="flex items-center gap-2.5 text-fg no-underline">
            <Logo />
            <span className="text-[17px] font-medium tracking-tight">Cadence</span>
          </Link>
          {firstRun ? (
            <div className="flex items-center gap-1">
              <button className="btn btn-ghost btn-sm" onClick={() => { addSamples(); nav('/app') }}>Explore samples</button>
              <button className="btn btn-sm" onClick={() => { setOnboarded(true); nav('/app') }}>Skip setup</button>
            </div>
          ) : first ? (
            <button className="btn btn-ghost btn-sm" onClick={() => { addSamples(); nav('/app') }}>Explore samples</button>
          ) : (
            <Link to="/app" className="btn btn-ghost btn-sm no-underline">Cancel</Link>
          )}
        </div>

        <ol className="m-0 mb-8 flex list-none items-center gap-3 p-0" aria-label="Progress">
          {stages.map((st, i) => (
            <li key={st} className="flex items-center gap-3">
              <button
                onClick={() => i <= step && setStep(i)}
                className="flex items-center gap-2.5 border-0 bg-transparent p-0"
                aria-current={i === step}
                style={{ color: i <= step ? 'var(--fg)' : 'var(--fg-3)' }}
              >
                <span className="grid h-7 w-7 place-items-center rounded-full border text-[12.5px]" style={{ background: i < step ? 'var(--tint)' : i === step ? 'var(--surface-3)' : 'transparent', color: i < step ? 'var(--on-tint)' : undefined, borderColor: i === step ? 'var(--line-2)' : 'var(--line)' }}>
                  {i < step ? <Check size={14} weight="bold" /> : i + 1}
                </span>
                <span className="text-[14px] font-medium">{LABELS[st]}</span>
              </button>
              {i < stages.length - 1 && <span className="h-px w-8 bg-line2 md:w-14" />}
            </li>
          ))}
        </ol>

        <AnimatePresence mode="wait">
          <motion.div key={stage} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.25 }}>
            {stage === 'look' && (
              <section>
                <p className="mb-3 text-[14px] text-fg2">{user ? `Welcome, ${user.name.split(' ')[0]}.` : 'Welcome.'} Two quick choices, then your first goal. You can change all of this later in Settings.</p>
                <h1 className="headline text-[38px] md:text-[52px]">Make it yours.</h1>
                <div className="mt-8 grid gap-5 lg:grid-cols-[1fr_1fr]">
                  <div className="card-flat flex flex-col gap-6 p-6">
                    <div>
                      <p className="mb-3 text-[14px] font-medium">Theme</p>
                      <Segmented id="ob-theme" value={themeMode} onChange={(v) => setAppearance({ themeMode: v })} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }, { value: 'system', label: 'System' }]} />
                    </div>
                    <div>
                      <p className="mb-3 text-[14px] font-medium">Colour</p>
                      <div className="mb-4 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Colour style">
                        {[{ on: false, name: 'Default', hint: 'Calm black and white' }, { on: true, name: 'My accent', hint: 'Your colour, everywhere' }].map((o) => (
                          <button key={o.name} role="radio" aria-checked={accentOn === o.on} onClick={() => setAppearance({ accentOn: o.on })} className="rounded-2xl border p-4 text-left" style={{ borderColor: accentOn === o.on ? 'var(--tint)' : 'var(--line)', background: accentOn === o.on ? 'var(--surface-2)' : 'transparent' }}>
                            <span className="block text-[14px] font-medium">{o.name}</span>
                            <span className="block text-[12.5px] text-fg2">{o.hint}</span>
                          </button>
                        ))}
                      </div>
                      {accentOn && (
                        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Accent colour">
                          {ACCENTS.map((c) => (
                            <button key={c} type="button" aria-label={`Accent ${c}`} aria-pressed={accent.toLowerCase() === c} onClick={() => setAppearance({ accent: c })} className="h-8 w-8 rounded-full border-0 p-0" style={{ background: c, boxShadow: accent.toLowerCase() === c ? `0 0 0 2px var(--surface), 0 0 0 4px ${c}` : 'inset 0 0 0 1px rgb(0 0 0 / .18)' }} />
                          ))}
                          <label className="relative grid h-8 w-8 cursor-pointer place-items-center overflow-hidden rounded-full border border-dashed border-line2 text-fg3" title="Pick any colour">
                            +
                            <input type="color" value={accent} onChange={(e) => setAppearance({ accent: e.target.value })} aria-label="Custom accent colour" className="absolute inset-0 h-full w-full opacity-0" />
                          </label>
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="card p-6" aria-label="Preview">
                    <p className="text-[12.5px] text-fg3">Preview</p>
                    <p className="num headline mt-1 text-[44px]" style={{ fontWeight: 300 }}>86%</p>
                    <div className="my-3 h-1.5 overflow-hidden rounded-full bg-surface3"><div className="h-full w-[72%] rounded-full bg-tint" /></div>
                    <div className="mb-4 flex items-center gap-1.5">
                      {[0.1, 0.3, 0.5, 0.7, 0.9, 1].map((l) => <span key={l} className="h-6 flex-1 rounded-md" style={{ background: heatBg(l) }} />)}
                    </div>
                    <p className="mb-4 text-[12.5px] text-fg2">The study map: darker means more studied.</p>
                    <div className="flex flex-wrap gap-2">
                      <span className="btn btn-primary btn-sm">Primary action</span>
                      <span className="chip" style={{ background: 'var(--tint)', color: 'var(--on-tint)', borderColor: 'transparent' }}>Selected</span>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {stage === 'goal' && (
              <section>
                {first && <p className="mb-3 text-[14px] text-fg2">{user ? `Welcome, ${user.name.split(' ')[0]}.` : 'Welcome.'} Let us set up your first goal. It takes about a minute.</p>}
                <h1 className="headline text-[38px] md:text-[52px]">What are you preparing for?</h1>
                <p className="mb-8 mt-3 max-w-[60ch] text-[15px] text-fg2">Say it in your own words, pick the kind of goal, then start from a preset or from nothing. Cadence works for any exam, interview, certification, deadline or skill.</p>

                <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
                  <div className="flex flex-col gap-2">
                    <label htmlFor="goal-title" className="text-[13px] font-medium text-fg2">Your goal</label>
                    <input id="goal-title" className="input" value={goalTitle} maxLength={120} onChange={(e) => setGoalTitle(e.target.value)} placeholder="For example: Organic chemistry final, AWS Solutions Architect, SAT in March" />
                  </div>
                  <div className="flex flex-col gap-2">
                    <label htmlFor="goal-target" className="text-[13px] font-medium text-fg2">Target (optional)</label>
                    <input id="goal-target" className="input" value={target} maxLength={80} onChange={(e) => setTarget(e.target.value)} placeholder="A grade, a score, or an outcome" />
                  </div>
                </div>

                <div className="mt-6">
                  <p className="mb-2 text-[13px] font-medium text-fg2">What kind of goal is it?</p>
                  <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Goal type">
                    {GOALS.map((g) => (
                      <button key={g.id} role="radio" aria-checked={goalType === g.id} onClick={() => chooseGoal(g.id)} title={g.hint} className="chip" style={goalType === g.id ? { background: 'var(--tint)', color: 'var(--on-tint)', borderColor: 'transparent', height: 34, padding: '0 16px' } : { height: 34, padding: '0 16px' }}>
                        {g.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mt-6 flex flex-col gap-2">
                  <label htmlFor="goal-notes" className="text-[13px] font-medium text-fg2">Anything the plan should know (optional)</label>
                  <input id="goal-notes" className="input" value={notes} maxLength={200} onChange={(e) => setNotes(e.target.value)} placeholder="For example: open book, two papers, weak at calculations" />
                </div>

                <h2 className="mb-1 mt-10 text-[17px] font-medium">Start from a preset</h2>
                <p className="mb-4 text-[13.5px] text-fg2">Presets only fill in starting topics. You can change everything, and suggestions can add more.</p>
                <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Preset categories">
                  {(['all', ...categories] as (Category | 'all')[]).map((c) => (
                    <button key={c} role="tab" aria-selected={category === c} onClick={() => setCategory(c)} className="chip" style={category === c ? { background: 'var(--tint)', color: 'var(--on-tint)', borderColor: 'transparent' } : undefined}>
                      {c === 'all' ? 'All' : CATEGORY_LABEL[c]}
                    </button>
                  ))}
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {shown.map((t) => {
                    const on = t.id === templateId
                    return (
                      <button key={t.id} onClick={() => pick(t.id)} aria-pressed={on} className="card relative overflow-hidden p-5 text-left" style={{ borderColor: on ? 'var(--fg)' : undefined }}>
                        <span className="mb-4 block h-1.5 w-10 rounded-full" style={{ background: t.accent }} />
                        <span className="block text-[16px] font-medium">{t.name}</span>
                        <span className="mt-1.5 block text-[13.5px] leading-relaxed text-fg2">{t.blurb}</span>
                        <span className="num mt-4 block text-[12px] text-fg3">{t.topics.length ? `${t.topics.length} topics` : 'No topics yet'}</span>
                        {on && <span className="absolute right-4 top-4 grid h-6 w-6 place-items-center rounded-full bg-tint" style={{ color: 'var(--on-tint)' }}><Check size={13} weight="bold" /></span>}
                      </button>
                    )
                  })}
                </div>
              </section>
            )}

            {stage === 'time' && (
              <section className="grid gap-8 lg:grid-cols-[1.4fr_1fr]">
                <div>
                  <h1 className="headline text-[38px] md:text-[52px]">When is it, and how much time do you have?</h1>
                  <div className="mt-8 grid gap-4 sm:grid-cols-3">
                    <label className="flex flex-col gap-2 text-[13px] font-medium text-fg2">
                      Plan name
                      <input className="input" value={name} placeholder={goalTitle || getTemplate(templateId).name} maxLength={80} onChange={(e) => setName(e.target.value)} />
                    </label>
                    <label className="flex flex-col gap-2 text-[13px] font-medium text-fg2">
                      Start planning from
                      <input className="input" type="date" value={start} max={addDays(exam, -1)} onChange={(e) => e.target.value && setStart(e.target.value)} />
                    </label>
                    <label className="flex flex-col gap-2 text-[13px] font-medium text-fg2">
                      {goalInfo.date}
                      <input className="input" type="date" value={exam} min={addDays(start, 1)} onChange={(e) => e.target.value && setExam(e.target.value)} />
                    </label>
                  </div>

                  <h2 className="mb-1 mt-9 text-[15px] font-medium">Hours you can study each weekday</h2>
                  <p className="mb-4 text-[13.5px] text-fg2">Drag a bar or use the arrow keys. The plan will never schedule more than this on any day.</p>
                  <HoursEditor weekly={weekly} onChange={(i, h) => setWeekly((w) => w.map((x, j) => (j === i ? h : x)))} />

                  <div className="mt-8 grid gap-4 sm:grid-cols-2">
                    <div className="flex flex-col gap-2">
                      <label htmlFor="max-session" className="text-[13px] font-medium text-fg2">Longest single session</label>
                      <Select id="max-session" label="Longest single session" value={prefs.maxSession ?? 60} onChange={(v) => setPrefs({ ...prefs, maxSession: Number(v) })} options={[30, 45, 60, 90, 120].map((m) => ({ value: m, label: `${m} minutes` }))} />
                    </div>
                    <div className="flex items-center justify-between gap-4 rounded-2xl border border-line bg-surface2 p-4">
                      <div>
                        <p className="text-[14px] font-medium">Timed mock tests</p>
                        <p className="text-[12.5px] text-fg2">Full length practice near the end.</p>
                      </div>
                      <Switch label="Timed mock tests" checked={prefs.mocks ?? true} onChange={(v) => setPrefs({ ...prefs, mocks: v })} />
                    </div>
                  </div>
                </div>
                <aside className="card h-fit p-6 lg:mt-[110px]">
                  <p className="text-[13px] text-fg3">Your window</p>
                  <p className="num headline mt-1 text-[48px]" style={{ fontWeight: 300 }}>{stats.days}</p>
                  <p className="text-[14px] text-fg2">study days, {fmtHours(weeklyTotal * 60)} a week</p>
                  <div className="my-5 h-px bg-line" />
                  <p className="num text-[14px]">{fmtHours(stats.avail)} available</p>
                  <p className="num mt-1 text-[14px] text-fg2">{topics.length ? `about ${fmtHours(stats.need)} would cover every topic well` : 'add topics in the next step'}</p>
                  <p className="mt-4 text-[13.5px] leading-relaxed" style={{ color: stats.avail >= stats.need ? 'var(--ok)' : 'var(--revise)' }}>
                    {!topics.length ? '' : stats.avail >= stats.need ? 'You have room. The plan will leave a buffer and add revision.' : 'Not everything will fit. Lower priority topics will wait, and you will see which and why.'}
                  </p>
                </aside>
              </section>
            )}

            {stage === 'topics' && (
              <section>
                <h1 className="headline text-[38px] md:text-[52px]">How well do you know each topic?</h1>
                <p className="mb-6 mt-3 max-w-[60ch] text-[15px] text-fg2">Rate importance in the exam and your own mastery today. Weak and important topics get the most time.</p>

                <TopicSuggest initialGoal={goalTitle || getTemplate(templateId).name} topics={topics} goalType={goalType} onAdd={(ts) => setTopics((cur) => [...cur, ...ts])} />

                <div className="card-flat my-5 flex flex-wrap items-center justify-between gap-4 p-4 md:px-5">
                  <div>
                    <p className="text-[14px] font-medium">Where are you starting from overall?</p>
                    <p className="text-[12.5px] text-fg2">Sets the same mastery on every topic. Fine tune any of them below.</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <Dots value={level} label="Overall starting level" onChange={setLevel} tone="var(--practice)" />
                    <button className="btn btn-sm" onClick={() => setTopics((ts) => ts.map((t) => ({ ...t, mastery: level, credit: 0 })))}>Apply to all</button>
                  </div>
                </div>

                <TopicEditor
                  topics={topics}
                  onChange={(id, p) => setTopics((ts) => ts.map((t) => (t.id === id ? { ...t, ...p } : t)))}
                  onAdd={(n) => setTopics((ts) => [...ts, newTopic(n)])}
                  onAddMany={(ns) => setTopics((ts) => [...ts, ...ns.map(newTopic)])}
                  onRemove={(id) => setTopics((ts) => ts.filter((t) => t.id !== id).map((t) => ({ ...t, prereqs: t.prereqs.filter((p) => p !== id) })))}
                />
              </section>
            )}
          </motion.div>
        </AnimatePresence>

        <div className="mt-10 flex items-center justify-between border-t border-line pt-5">
          <button className="btn" onClick={() => setStep((s) => s - 1)} disabled={step === 0}><ArrowLeft size={16} />Back</button>
          {step < stages.length - 1 ? (
            <button className="btn btn-primary" onClick={() => setStep((s) => s + 1)} disabled={!validBy[stage]}>Continue<ArrowRight size={16} /></button>
          ) : (
            <button className="btn btn-primary" onClick={build} disabled={!validBy.topics}>Build my plan<ArrowRight size={16} /></button>
          )}
        </div>
      </div>
    </div>
  )
}
