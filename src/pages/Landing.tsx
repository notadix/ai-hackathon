import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import { ArrowRight, ArrowsClockwise, Compass, HandGrabbing, Moon, ShieldCheck, Sun, Target } from '@phosphor-icons/react'
import { Slider } from '../components/controls'
import { Logo, Orbs, Segmented, spring } from '../components/ui'
import { addDays, dayNum, dow, fmtHours, fmtMin, fmtShort, range, weekStart, DOW_SHORT } from '../engine/dates'
import { scoreFor, sessionsOn } from '../engine/scheduler'
import { computeAllocation } from '../engine/scheduler'
import { ALL_TEMPLATES, profilePlans } from '../engine/templates'
import { KIND_LABEL, KINDS } from '../engine/types'
import { validatePlan } from '../engine/validate'
import { useStore } from '../store'

export default function Landing() {
  const nav = useNavigate()
  const { user, theme, toggleTheme, continueAsGuest } = useStore()
  const plans = useMemo(() => profilePlans(), [])
  const guest = () => {
    continueAsGuest()
    nav('/app')
  }
  return (
    <div className="relative overflow-hidden">
      <header className="relative z-20 mx-auto flex h-[68px] max-w-[1240px] items-center justify-between px-5 md:px-8">
        <Link to="/" className="flex items-center gap-2.5 text-fg no-underline">
          <Logo />
          <span className="text-[17px] font-medium tracking-tight">Cadence</span>
        </Link>
        <nav className="flex items-center gap-1" aria-label="Site">
          <a href="#engine" className="btn btn-ghost btn-sm hidden no-underline md:inline-flex">How it decides</a>
          <a href="#students" className="btn btn-ghost btn-sm hidden no-underline md:inline-flex">Students</a>
          <button className="icon-btn" onClick={toggleTheme} aria-label="Toggle theme">{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button>
          {user ? (
            <Link to="/app" className="btn btn-primary btn-sm no-underline">Open app</Link>
          ) : (
            <>
              <Link to="/login" className="btn btn-ghost btn-sm hidden no-underline sm:inline-flex">Log in</Link>
              <Link to="/login?mode=signup" className="btn btn-primary btn-sm no-underline">Get started</Link>
            </>
          )}
        </nav>
      </header>

      {/* hero */}
      <section className="relative">
        <Orbs />
        <div className="relative z-10 mx-auto grid max-w-[1240px] items-center gap-10 px-5 pb-20 pt-10 md:px-8 lg:grid-cols-[1fr_1.15fr] lg:pt-16">
          <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}>
            <h1 className="headline text-[48px] sm:text-[60px] lg:text-[68px]">Study plans that explain themselves.</h1>
            <p className="mt-6 max-w-[44ch] text-[17px] leading-relaxed text-fg2">Cadence ranks every topic by mastery, importance and time left, then fills your week without ever overbooking you.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to={user ? '/app' : '/login?mode=signup'} className="btn btn-primary h-12 px-7 text-[15px] no-underline">{user ? 'Open app' : 'Get started'}<ArrowRight size={17} /></Link>
              <button className="btn h-12 px-7 text-[15px]" onClick={guest}>Explore as guest</button>
            </div>
          </motion.div>
          <motion.div initial={{ opacity: 0, y: 28 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}>
            <MiniWeek plan={plans[0]} />
          </motion.div>
        </div>
      </section>

      {/* engine demo */}
      <section id="engine" className="mx-auto max-w-[1240px] px-5 py-20 md:px-8">
        <Engine />
      </section>

      {/* bento */}
      <section className="mx-auto max-w-[1240px] px-5 py-12 md:px-8">
        <h2 className="headline max-w-[18ch] text-[38px] md:text-[52px]">Built for the way plans actually break.</h2>
        <div className="mt-10 grid gap-4 md:grid-cols-6">
          <div className="card relative overflow-hidden p-7 md:col-span-3">
            <div className="orb" style={{ width: 300, height: 300, right: -80, top: -80, background: 'var(--orb-a)' }} />
            <HandGrabbing size={26} className="relative" />
            <h3 className="relative mt-5 text-[22px] font-light tracking-tight">Drag it where it fits</h3>
            <p className="relative mt-2 max-w-[40ch] text-[14.5px] text-fg2">Move any session to another day. Days glow green when it fits your hours and red when it would not.</p>
            <div className="relative mt-6 flex gap-2">
              {(['learn', 'practice', 'revise'] as const).map((k, i) => (
                <motion.div key={k} className={`k-${k} kbg rounded-xl px-3 py-2 text-[12.5px] font-medium`} animate={{ y: [0, -6, 0] }} transition={{ duration: 3, repeat: Infinity, delay: i * 0.4, ease: 'easeInOut' }}>
                  {KIND_LABEL[k]}
                </motion.div>
              ))}
            </div>
          </div>
          <div className="card p-7 md:col-span-3" style={{ background: 'color-mix(in oklab, var(--learn) 7%, var(--surface))' }}>
            <Target size={26} />
            <h3 className="mt-5 text-[22px] font-light tracking-tight">Every hour has a reason</h3>
            <p className="mt-2 text-[14.5px] leading-relaxed text-fg2">{WHY(plans[0])}</p>
          </div>
          <div className="card p-7 md:col-span-2">
            <ShieldCheck size={26} />
            <p className="num headline mt-5 text-[52px]" style={{ fontWeight: 300 }}>0 h</p>
            <p className="text-[14.5px] text-fg2">scheduled beyond what you said you have. Checked every day and every week.</p>
          </div>
          <div className="card p-7 md:col-span-2">
            <ArrowsClockwise size={26} />
            <h3 className="mt-5 text-[22px] font-light tracking-tight">Miss a day, keep going</h3>
            <p className="mt-2 text-[14.5px] text-fg2">Tick off sessions, re-rate a topic, regenerate. Finished work is kept and the rest is re-planned from today.</p>
          </div>
          <div className="card p-7 md:col-span-2">
            <Compass size={26} />
            <h3 className="mt-5 text-[22px] font-light tracking-tight">Any subject</h3>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {ALL_TEMPLATES.slice(0, 4).map((t) => <span key={t.id} className="chip">{t.name}</span>)}
              <span className="chip">Your own</span>
            </div>
          </div>
        </div>
      </section>

      {/* students */}
      <section id="students" className="mx-auto max-w-[1240px] px-5 py-20 md:px-8">
        <Students plans={plans} />
      </section>

      {/* final */}
      <section className="relative mx-auto max-w-[1240px] px-5 pb-24 pt-8 md:px-8">
        <div className="card relative overflow-hidden px-8 py-16 md:px-16">
          <Orbs />
          <div className="relative">
            <h2 className="headline max-w-[16ch] text-[40px] md:text-[60px]">Build the plan you can actually keep.</h2>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to={user ? '/app' : '/login?mode=signup'} className="btn btn-primary h-12 px-7 text-[15px] no-underline">{user ? 'Open app' : 'Get started'}<ArrowRight size={17} /></Link>
            </div>
          </div>
        </div>
        <p className="mt-8 text-center text-[13px] text-fg3">Cadence. Study planning that shows its work.</p>
      </section>
    </div>
  )
}

function WHY(plan: ReturnType<typeof profilePlans>[number]) {
  const a = computeAllocation(plan)
  const t = a.analyses[0]
  return `${t.topic.name} ranked first of ${a.analyses.length} for ${plan.name.split(' ')[0]}: mastery ${t.effMastery.toFixed(0)} of 5, importance ${t.topic.importance} of 5, ${a.daysLeft} days left. It gets ${(t.share * 100).toFixed(0)}% of the time, and the plan says so.`
}

function MiniWeek({ plan }: { plan: ReturnType<typeof profilePlans>[number] }) {
  const ws = addDays(weekStart(plan.start), 14)
  const days = range(ws, addDays(ws, 6))
  return (
    <div className="card relative overflow-hidden p-4 md:p-5" aria-label="Preview of a real generated week">
      <div className="mb-4 flex items-center justify-between px-1">
        <div>
          <p className="text-[14px] font-medium">{plan.name}</p>
          <p className="num text-[12px] text-fg3">Week of {fmtShort(ws)}</p>
        </div>
        <div className="flex gap-3">
          {KINDS.slice(0, 3).map((k) => (
            <span key={k} className={`k-${k} inline-flex items-center gap-1.5 text-[11.5px] text-fg2`}><span className="kbar h-2 w-2 rounded-[3px]" />{KIND_LABEL[k]}</span>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-4 gap-2 md:grid-cols-5 xl:grid-cols-7">
        {days.map((d, i) => {
          const ss = sessionsOn(plan, d)
          const cap = plan.weekly[dow(d)] * 60
          const used = ss.reduce((a, s) => a + s.minutes, 0)
          return (
            <motion.div key={d} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 + i * 0.05, ...spring }} className={`soft flex min-h-[210px] flex-col gap-1.5 p-2 ${i > 4 ? 'max-xl:hidden' : i > 3 ? 'max-md:hidden' : ''}`}>
              <div className="flex items-baseline justify-between px-1">
                <span className="text-[11px] text-fg3">{DOW_SHORT[dow(d)]}</span>
                <span className="num text-[15px]">{dayNum(d)}</span>
              </div>
              <div className="mx-1 h-1 overflow-hidden rounded-full bg-surface3"><div className="h-full rounded-full" style={{ width: `${cap ? (used / cap) * 100 : 0}%`, background: 'var(--practice)' }} /></div>
              {ss.map((s) => (
                <div key={s.id} className={`k-${s.kind} kbg rounded-lg p-1.5`}>
                  <p className="line-clamp-2 text-[11px] font-medium leading-snug">{plan.topics.find((t) => t.id === s.topicId)?.name ?? 'Timed mock'}</p>
                  <p className="num mt-0.5 text-[10.5px] text-fg2">{fmtMin(s.minutes)}</p>
                </div>
              ))}
              {ss.length === 0 && <p className="m-auto text-[11px] text-fg3">Rest</p>}
            </motion.div>
          )
        })}
      </div>
    </div>
  )
}

const RIVALS: [number, number][] = [[3, 2], [4, 4], [5, 3], [2, 5], [3, 4]]

function Engine() {
  const [mastery, setMastery] = useState(2)
  const [importance, setImportance] = useState(5)
  const [days, setDays] = useState(30)
  const score = scoreFor(importance, mastery, days)
  const rivals = RIVALS.map(([i, m]) => scoreFor(i, m, days))
  const rank = rivals.filter((r) => r > score).length + 1
  const max = 130
  const sliders = [
    { l: 'Your mastery', v: mastery, s: setMastery, min: 1, max: 5, f: (v: number) => `${v} of 5` },
    { l: 'Importance in the exam', v: importance, s: setImportance, min: 1, max: 5, f: (v: number) => `${v} of 5` },
    { l: 'Days until the exam', v: days, s: setDays, min: 2, max: 90, f: (v: number) => `${v} days` },
  ]
  return (
    <div className="grid items-center gap-10 lg:grid-cols-[1fr_1fr]">
      <div>
        <h2 className="headline text-[38px] md:text-[52px]">Move the sliders. Watch the priority change.</h2>
        <p className="mt-4 max-w-[48ch] text-[15.5px] leading-relaxed text-fg2">This is the real scoring formula from the planner, not an illustration. Weak, heavily examined topics climb. Time pressure sharpens the focus as the exam nears.</p>
      </div>
      <div className="card p-6 md:p-8">
        <div className="flex flex-col gap-6">
          {sliders.map((s) => (
            <div key={s.l}>
              <div className="mb-2 flex justify-between text-[13.5px]"><label htmlFor={s.l}>{s.l}</label><span className="num text-fg2">{s.f(s.v)}</span></div>
              <Slider id={s.l} value={s.v} min={s.min} max={s.max} onChange={s.s} />
            </div>
          ))}
        </div>
        <div className="mt-8 border-t border-line pt-6">
          <div className="flex items-end justify-between">
            <div>
              <p className="text-[13px] text-fg3">Priority score</p>
              <p className="num headline text-[56px] leading-none" style={{ fontWeight: 300 }}>{score.toFixed(0)}</p>
            </div>
            <p className="max-w-[18ch] text-right text-[14px] text-fg2">Ranks {rank} of 6 against five other topics.</p>
          </div>
          <div className="mt-4 h-2 overflow-hidden rounded-full bg-surface3">
            <motion.div className="h-full rounded-full bg-tint" animate={{ width: `${Math.min(100, (score / max) * 100)}%` }} transition={spring} />
          </div>
        </div>
      </div>
    </div>
  )
}

function Students({ plans }: { plans: ReturnType<typeof profilePlans> }) {
  const [i, setI] = useState(0)
  const p = plans[i]
  const v = useMemo(() => validatePlan(p), [p])
  const a = useMemo(() => computeAllocation(p), [p])
  const max = Math.max(...v.weeks.map((w) => w.capacity), 1)
  return (
    <div>
      <h2 className="headline max-w-[20ch] text-[38px] md:text-[52px]">Three students, three very different plans.</h2>
      <div className="mt-8"><Segmented id="students" value={String(i)} onChange={(x) => setI(Number(x))} options={plans.map((x, k) => ({ value: String(k), label: x.name.split(' ')[0] }))} /></div>
      <motion.div key={p.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mt-6 grid gap-4 lg:grid-cols-[1fr_1.3fr]">
        <div className="card p-7">
          <h3 className="text-[22px] font-light tracking-tight">{p.name}</h3>
          <p className="mt-2 text-[14.5px] leading-relaxed text-fg2">{{ aisha: 'Strong overall, 6 hours a week, six weeks left. Weak on recursion and trees.', rohan: 'New to most topics, 15 hours a week, six weeks left. Needs a long ramp up and lots of practice.', meera: 'Weekends only, two weeks left. Not everything fits, so the planner chooses.' }[p.name.split(' ')[0].toLowerCase()]}</p>
          <dl className="m-0 mt-6 grid grid-cols-2 gap-4">
            {[
              ['Study days', String(a.daysLeft)],
              ['Per week', fmtHours(p.weekly.reduce((x, y) => x + y, 0) * 60)],
              ['Scheduled', fmtMin(v.totalScheduled)],
              ['Available', fmtMin(v.totalCapacity)],
            ].map(([k, val]) => (
              <div key={k}><dt className="text-[12px] text-fg3">{k}</dt><dd className="num m-0 text-[20px]">{val}</dd></div>
            ))}
          </dl>
          <div className="mt-6 flex items-center gap-2 text-[13.5px]" style={{ color: v.ok ? 'var(--ok)' : 'var(--danger)' }}>
            <ShieldCheck size={18} weight="fill" />{v.checks.filter((c) => c.pass).length} of {v.checks.length} availability checks pass
          </div>
        </div>
        <div className="card p-7">
          <p className="mb-4 text-[13px] text-fg3">Hours per week: planned against available</p>
          <div className="flex items-end gap-2" style={{ height: 150 }}>
            {v.weeks.map((w) => (
              <div key={w.start} className="relative h-full flex-1" title={`${fmtMin(w.scheduled)} of ${fmtMin(w.capacity)}`}>
                <div className="absolute inset-x-0 bottom-0 rounded-md bg-surface3" style={{ height: `${(w.capacity / max) * 100}%` }} />
                <motion.div className="absolute inset-x-0 bottom-0 rounded-md bg-tint" initial={{ height: 0 }} animate={{ height: `${(w.scheduled / max) * 100}%` }} transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }} />
              </div>
            ))}
          </div>
          <p className="mb-2 mt-6 text-[13px] text-fg3">Top priorities</p>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {a.analyses.slice(0, 3).map((t) => (
              <li key={t.topic.id} className="flex justify-between text-[14px]"><span>{t.topic.name}</span><span className="num text-fg2">{fmtMin(t.learn + t.practice + t.revise)}</span></li>
            ))}
          </ul>
          {a.analyses.some((t) => t.deferred) && <p className="mt-4 text-[13px]" style={{ color: 'var(--revise)' }}>{a.analyses.filter((t) => t.deferred).map((t) => t.topic.name).join(' and ')} had to wait. The plan says why.</p>}
        </div>
      </motion.div>
    </div>
  )
}
