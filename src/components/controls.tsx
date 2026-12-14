import { useRef, useState } from 'react'
import { motion } from 'motion/react'
import { CaretDown, Minus, Plus } from '@phosphor-icons/react'
import { SWATCHES } from '../lib/kinds'

export function Slider({
  id,
  value,
  min,
  max,
  step = 1,
  onChange,
  label,
}: {
  id: string
  value: number
  min: number
  max: number
  step?: number
  onChange: (v: number) => void
  label?: string
}) {
  const pct = ((value - min) / (max - min)) * 100
  return (
    <input
      id={id}
      aria-label={label}
      type="range"
      className="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      style={{ ['--p' as string]: `${pct}%` }}
    />
  )
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} className="switch" onClick={() => onChange(!checked)}>
      <span className="knob" />
    </button>
  )
}

export function Select<T extends string | number>({
  id,
  value,
  options,
  onChange,
  label,
}: {
  id?: string
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
  label: string
}) {
  return (
    <div className="relative">
      <select
        id={id}
        aria-label={label}
        className="select"
        value={String(value)}
        onChange={(e) => {
          const raw = e.target.value
          const match = options.find((o) => String(o.value) === raw)
          if (match) onChange(match.value)
        }}
      >
        {options.map((o) => (
          <option key={String(o.value)} value={String(o.value)}>
            {o.label}
          </option>
        ))}
      </select>
      <CaretDown size={14} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-fg3" />
    </div>
  )
}

export function Stepper({
  value,
  onChange,
  min = 0,
  max = 24,
  step = 0.5,
  format = (v: number) => `${v}h`,
  label,
}: {
  value: number
  onChange: (v: number) => void
  min?: number
  max?: number
  step?: number
  format?: (v: number) => string
  label: string
}) {
  const set = (v: number) => onChange(Math.min(max, Math.max(min, Math.round(v / step) * step)))
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" onClick={() => set(value - step)} disabled={value <= min} aria-label={`Decrease ${label}`}>
        <Minus size={14} />
      </button>
      <span className="num min-w-[52px] text-center text-[13.5px]" aria-live="polite">{format(value)}</span>
      <button type="button" onClick={() => set(value + step)} disabled={value >= max} aria-label={`Increase ${label}`}>
        <Plus size={14} />
      </button>
    </div>
  )
}

/** Seven draggable bars: click or drag a bar to set the hours for that weekday. */
export function HoursEditor({ weekly, onChange, max = 8 }: { weekly: number[]; onChange: (i: number, h: number) => void; max?: number }) {
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
  return (
    <div className="grid grid-cols-7 gap-2 sm:gap-3">
      {weekly.map((h, i) => (
        <Bar key={i} day={days[i]} value={h} max={max} onChange={(v) => onChange(i, v)} />
      ))}
    </div>
  )
}

function Bar({ day, value, max, onChange }: { day: string; value: number; max: number; onChange: (v: number) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState(false)
  const setFrom = (clientY: number) => {
    const r = ref.current!.getBoundingClientRect()
    const t = 1 - Math.min(1, Math.max(0, (clientY - r.top) / r.height))
    onChange(Math.round((t * max) / 0.5) * 0.5)
  }
  return (
    <div className="flex flex-col items-center gap-2">
      <div
        ref={ref}
        role="slider"
        tabIndex={0}
        aria-label={`Hours on ${day}`}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={`${value} hours`}
        className="relative h-28 w-full max-w-[56px] cursor-ns-resize touch-none overflow-hidden rounded-2xl border border-line2 bg-surface2"
        style={{ borderColor: drag ? 'var(--fg-3)' : undefined, transition: 'border-color .15s ease' }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          setDrag(true)
          setFrom(e.clientY)
        }}
        onPointerMove={(e) => drag && setFrom(e.clientY)}
        onPointerUp={() => setDrag(false)}
        onPointerCancel={() => setDrag(false)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowRight') (e.preventDefault(), onChange(Math.min(max, value + 0.5)))
          if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') (e.preventDefault(), onChange(Math.max(0, value - 0.5)))
          if (e.key === 'Home') onChange(0)
          if (e.key === 'End') onChange(max)
        }}
      >
        <motion.div className="absolute inset-x-0 bottom-0 bg-tint" initial={false} animate={{ height: `${(value / max) * 100}%` }} transition={{ type: 'spring', stiffness: 380, damping: 34 }} />
        <span className="num absolute inset-x-0 top-2 text-center text-[12.5px] mix-blend-difference" style={{ color: '#fff' }}>{value ? `${value}h` : ''}</span>
      </div>
      <span className="text-[12px] text-fg3">{day}</span>
    </div>
  )
}

export function ColorPicker({ value, onChange, label }: { value: string; onChange: (c: string) => void; label: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={label}>
      {SWATCHES.map((c) => (
        <button
          key={c}
          type="button"
          onClick={() => onChange(c)}
          aria-label={`${label} ${c}`}
          aria-pressed={value.toLowerCase() === c}
          className="relative h-7 w-7 rounded-full border-0 p-0"
          style={{ background: c, boxShadow: value.toLowerCase() === c ? `0 0 0 2px var(--surface), 0 0 0 4px ${c}` : 'inset 0 0 0 1px rgb(0 0 0 / .18)', transition: 'box-shadow .15s ease' }}
        />
      ))}
      <label className="relative grid h-7 w-7 cursor-pointer place-items-center overflow-hidden rounded-full border border-dashed border-line2 text-fg3" title="Pick any colour">
        <Plus size={12} />
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} aria-label={`${label} custom colour`} className="absolute inset-0 h-full w-full opacity-0" />
      </label>
    </div>
  )
}
