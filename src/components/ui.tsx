import { motion, AnimatePresence } from 'motion/react'
import { X } from '@phosphor-icons/react'
import { useEffect, useRef, type ReactNode } from 'react'
import { useKindLabel, useStore } from '../store'

export const spring = { type: 'spring' as const, stiffness: 260, damping: 26 }

export function KindTag({ kind, small }: { kind: string; small?: boolean }) {
  const label = useKindLabel()
  return (
    <span className={`k-${kind} chip kbg ktext`} style={{ height: small ? 22 : 26, fontSize: small ? 11 : 12 }}>
      {label(kind)}
    </span>
  )
}

export function Dots({
  value,
  max = 5,
  onChange,
  label,
  tone = 'var(--fg)',
  cell = 22,
}: {
  value: number
  max?: number
  onChange?: (v: number) => void
  label: string
  tone?: string
  cell?: number
}) {
  const w = Math.round(cell * 0.78)
  return (
    <div className="inline-flex items-center" role="group" aria-label={label}>
      {Array.from({ length: max }, (_, i) => {
        const on = i < Math.round(value)
        const Tag = onChange ? 'button' : 'span'
        return (
          <Tag
            key={i}
            {...(onChange ? { type: 'button' as const, onClick: () => onChange(i + 1), 'aria-label': `${label} ${i + 1} of ${max}` } : {})}
            className={onChange ? 'hit hit-y grid place-items-center' : 'grid place-items-center'}
            style={{ width: w + 4, height: cell, cursor: onChange ? 'pointer' : 'default', background: 'transparent', border: 0, padding: 0 }}
          >
            <span
              style={{
                width: w,
                height: 6,
                borderRadius: 99,
                background: on ? tone : 'var(--surface-3)',
                transition: 'background-color .2s ease, transform .15s ease',
              }}
            />
          </Tag>
        )
      })}
    </div>
  )
}

export function Ring({ value, size = 132, stroke = 10, children }: { value: number; size?: number; stroke?: number; children?: ReactNode }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-3)" strokeWidth={stroke} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--tint)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - Math.min(1, Math.max(0, value))) }}
          transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  )
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  id,
}: {
  value: T
  options: { value: T; label: ReactNode }[]
  onChange: (v: T) => void
  id: string
}) {
  return (
    <div className="inline-flex rounded-full border border-line bg-surface2 p-1" role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className="relative h-8 rounded-full px-4 text-[13px] font-medium"
          style={{ color: value === o.value ? 'var(--on-tint)' : 'var(--fg-2)', background: 'transparent', border: 0 }}
        >
          {value === o.value && (
            <motion.span layoutId={`seg-${id}`} className="absolute inset-0 rounded-full" style={{ background: 'var(--tint)' }} transition={spring} />
          )}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  )
}

export function Drawer({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const panel = useRef<HTMLElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    if (!open) return
    const back = document.activeElement as HTMLElement | null
    const t = setTimeout(() => panel.current?.focus(), 30)
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current()
    }
    window.addEventListener('keydown', h)
    return () => {
      clearTimeout(t)
      window.removeEventListener('keydown', h)
      back?.focus?.()
    }
  }, [open])
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            className="fixed inset-0 z-40"
            style={{ background: 'rgb(0 0 0 / 0.45)', backdropFilter: 'blur(3px)' }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.aside
            className="fixed right-3 top-3 bottom-3 z-50 flex w-[min(440px,calc(100vw-24px))] flex-col overflow-hidden rounded-[24px] border border-line2 bg-surface"
            style={{ boxShadow: '0 30px 80px -20px rgb(0 0 0 / .7)' }}
            initial={{ x: 480, opacity: 0.5 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 480, opacity: 0 }}
            transition={spring}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            ref={panel}
            tabIndex={-1}
          >
            <div className="flex items-center justify-between border-b border-line px-6 py-4">
              <h2 className="text-[15px] font-medium">{title}</h2>
              <button className="icon-btn" onClick={onClose} aria-label="Close">
                <X size={18} />
              </button>
            </div>
            <div className="scroll-thin flex-1 overflow-y-auto p-6">{children}</div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  )
}

export function Toasts() {
  const toasts = useStore((s) => s.toasts)
  return (
    <div className="pointer-events-none fixed bottom-24 left-1/2 z-[70] flex -translate-x-1/2 flex-col items-center gap-2 md:bottom-5" aria-live="polite">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ y: 20, opacity: 0, scale: 0.96 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 10, opacity: 0 }}
            transition={spring}
            className="pointer-events-auto max-w-[min(520px,92vw)] rounded-full border px-5 py-2.5 text-[13.5px] font-medium"
            style={{
              background: 'var(--surface-3)',
              borderColor: t.tone === 'error' ? 'color-mix(in oklab, var(--danger) 50%, transparent)' : 'var(--line-2)',
              color: t.tone === 'error' ? 'var(--danger)' : 'var(--fg)',
              boxShadow: '0 16px 40px -12px rgb(0 0 0 / .6)',
            }}
          >
            <span>{t.text}</span>
            {t.action && (
              <button
                className="ml-3 rounded-full border-0 bg-transparent px-1 text-[13px] font-semibold underline underline-offset-2"
                style={{ color: 'var(--fg)' }}
                onClick={() => {
                  t.action!.run()
                  useStore.getState().dismissToast(t.id)
                }}
              >
                {t.action.label}
              </button>
            )}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}

export function Empty({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="grid place-items-center gap-2 rounded-2xl border border-dashed border-line2 px-6 py-10 text-center">
      <p className="text-[15px] font-medium">{title}</p>
      <p className="max-w-[40ch] text-[13.5px] text-fg2">{body}</p>
      {action}
    </div>
  )
}

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <span className="grid place-items-center rounded-[9px] bg-tint" style={{ width: size, height: size }} aria-hidden>
      <svg width={size * 0.62} height={size * 0.62} viewBox="0 0 20 20" fill="none">
        <path d="M2 12c2.2-6.5 4.2-6.5 6 0s3.8 6.5 6 0 3-4.6 4-4.6" stroke="var(--on-tint)" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    </span>
  )
}

export function Orbs() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden style={{ maskImage: 'linear-gradient(to bottom, #000 62%, transparent)', WebkitMaskImage: 'linear-gradient(to bottom, #000 62%, transparent)' }}>
      <div className="orb" style={{ width: 520, height: 520, left: '-8%', top: '-14%', background: 'var(--orb-a)' }} />
      <div className="orb" style={{ width: 420, height: 420, right: '-6%', top: '8%', background: 'var(--orb-b)' }} />
      <div className="orb" style={{ width: 380, height: 380, left: '38%', top: '34%', background: 'var(--orb-c)' }} />
    </div>
  )
}
