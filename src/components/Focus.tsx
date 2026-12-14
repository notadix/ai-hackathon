import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { CheckCircle, Pause, Play, X } from '@phosphor-icons/react'
import { fmtMin } from '../engine/dates'
import { useKindLabel, useStore } from '../store'
import { Ring, spring } from './ui'

const mmss = (ms: number) => {
  const s = Math.ceil(ms / 1000)
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

/** A quiet countdown for the session you are doing. Finishing it ticks the session off. */
export default function Focus() {
  const { focus, plans, pauseFocus, resumeFocus, stopFocus, toggleDone, toast } = useStore()
  const label = useKindLabel()
  const [now, setNow] = useState(Date.now())
  const plan = plans.find((p) => p.id === focus?.planId)
  const session = plan?.sessions.find((s) => s.id === focus?.sid)
  const topic = plan?.topics.find((t) => t.id === session?.topicId)
  const left = focus ? (focus.pausedLeft ?? Math.max(0, focus.endsAt - now)) : 0

  useEffect(() => {
    if (!focus) return
    const t = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(t)
  }, [focus])

  const finish = (auto: boolean) => {
    if (plan && session && !session.done) toggleDone(plan.id, session.id)
    stopFocus()
    toast(auto ? 'Time is up. Session marked done.' : 'Session marked done. Nice work.', 'ok')
  }

  useEffect(() => {
    if (focus && focus.pausedLeft === null && left <= 0) finish(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left, focus])

  useEffect(() => {
    if (!focus) return
    const prev = document.title
    document.title = `${mmss(left)} · ${topic?.name ?? 'Focus'}`
    return () => {
      document.title = prev
    }
  }, [focus, left, topic?.name])

  useEffect(() => {
    if (!focus) return
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape') stopFocus()
      if (e.key === ' ' && (e.target as HTMLElement).tagName !== 'BUTTON') {
        e.preventDefault()
        focus.pausedLeft === null ? pauseFocus() : resumeFocus()
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [focus, pauseFocus, resumeFocus, stopFocus])

  return (
    <AnimatePresence>
      {focus && session && (
        <motion.div className="fixed inset-0 z-[55] grid place-items-center px-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} style={{ background: 'color-mix(in oklab, var(--bg) 88%, transparent)', backdropFilter: 'blur(14px)' }} role="dialog" aria-label="Focus timer">
          <motion.div initial={{ y: 16, scale: 0.97 }} animate={{ y: 0, scale: 1 }} exit={{ y: 8, opacity: 0 }} transition={spring} className="flex w-full max-w-[420px] flex-col items-center gap-6 text-center">
            <div className={`k-${session.kind}`}>
              <span className="chip kbg ktext">{label(session.kind)}</span>
              <h2 className="mt-4 text-[26px] font-light leading-tight tracking-tight">{topic?.name ?? 'Timed mock test'}</h2>
              <p className="num mt-1 text-[13px] text-fg2">{fmtMin(session.minutes)} session</p>
            </div>
            <Ring value={1 - left / focus.total} size={220} stroke={8}>
              <div>
                <div className="num text-[52px] font-light leading-none" aria-live="off">{mmss(left)}</div>
                <div className="mt-2 text-[12.5px] text-fg3">{focus.pausedLeft !== null ? 'Paused' : 'Stay with it'}</div>
              </div>
            </Ring>
            <div className="flex flex-wrap justify-center gap-2">
              <button className="btn btn-primary" onClick={() => (focus.pausedLeft === null ? pauseFocus() : resumeFocus())}>
                {focus.pausedLeft === null ? <Pause size={16} weight="fill" /> : <Play size={16} weight="fill" />}
                {focus.pausedLeft === null ? 'Pause' : 'Resume'}
              </button>
              <button className="btn" onClick={() => finish(false)}><CheckCircle size={16} />Finish now</button>
              <button className="btn btn-ghost" onClick={stopFocus}><X size={16} />Cancel</button>
            </div>
            <p className="text-[12px] text-fg3">Space to pause, Esc to leave.</p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
