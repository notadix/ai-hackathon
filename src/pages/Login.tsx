import { useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Eye, EyeSlash, ShieldCheck, Sparkle, Database, Moon, Sun } from '@phosphor-icons/react'
import { Logo, Orbs, Segmented, spring } from '../components/ui'
import { useStore } from '../store'

export default function Login() {
  const [params] = useSearchParams()
  const nav = useNavigate()
  const { user, authenticate, continueAsGuest, theme, toggleTheme } = useStore()
  const [mode, setMode] = useState<'login' | 'signup'>(params.get('mode') === 'signup' ? 'signup' : 'login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (user) return <Navigate to="/app" replace />

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (mode === 'signup' && !name.trim()) return setError('Enter your name.')
    if (!email.trim()) return setError('Enter your email.')
    if (password.length < (mode === 'signup' ? 8 : 1)) return setError(mode === 'signup' ? 'Use a password with at least 8 characters.' : 'Enter your password.')
    setBusy(true)
    try {
      await authenticate(mode, { name, email, password })
      nav('/app', { replace: true })
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="relative grid min-h-[100dvh] overflow-hidden lg:grid-cols-[1.05fr_1fr]">
      <Orbs />
      <div className="relative z-10 flex flex-col px-6 py-6 md:px-12">
        <div className="flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5 text-fg no-underline">
            <Logo />
            <span className="text-[17px] font-medium tracking-tight">Cadence</span>
          </Link>
          <button className="icon-btn" onClick={toggleTheme} aria-label="Toggle theme">
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
        </div>

        <div className="m-auto w-full max-w-[420px] py-10">
          <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={spring}>
            <h1 className="headline text-[40px] md:text-[48px]">{mode === 'login' ? 'Welcome back' : 'Make your plan'}</h1>
            <p className="mb-7 mt-3 text-[15px] text-fg2">
              {mode === 'login' ? 'Log in to pick up where your plan left off.' : 'Create an account so your plans are saved and follow you to any device.'}
            </p>
            <div className="mb-6">
              <Segmented
                id="auth"
                value={mode}
                onChange={(m) => {
                  setMode(m)
                  setError('')
                }}
                options={[
                  { value: 'login', label: 'Log in' },
                  { value: 'signup', label: 'Sign up' },
                ]}
              />
            </div>

            <form onSubmit={submit} noValidate className="flex flex-col gap-4">
              <AnimatePresence initial={false}>
                {mode === 'signup' && (
                  <motion.div key="name" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                    <Field label="Name" id="name">
                      <input id="name" className="input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Aisha Rahman" />
                    </Field>
                  </motion.div>
                )}
              </AnimatePresence>
              <Field label="Email" id="email">
                <input id="email" type="email" className="input" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@school.edu" />
              </Field>
              <Field label="Password" id="password" help={mode === 'signup' ? 'At least 8 characters.' : undefined}>
                <div className="relative">
                  <input
                    id="password"
                    type={show ? 'text' : 'password'}
                    className="input pr-12"
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button type="button" className="icon-btn absolute right-1 top-1" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide password' : 'Show password'}>
                    {show ? <EyeSlash size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </Field>

              <AnimatePresence>
                {error && (
                  <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} role="alert" className="rounded-xl border px-4 py-3 text-[13.5px]" style={{ color: 'var(--danger)', borderColor: 'color-mix(in oklab, var(--danger) 40%, transparent)', background: 'color-mix(in oklab, var(--danger) 8%, transparent)' }}>
                    {error}
                  </motion.p>
                )}
              </AnimatePresence>

              <button className="btn btn-primary h-12 text-[15px]" type="submit" disabled={busy}>
                {busy ? 'One moment' : mode === 'login' ? 'Log in' : 'Create account'}
              </button>
            </form>

            <button
              className="mt-4 w-full border-0 bg-transparent py-2 text-[13.5px] text-fg2 hover:text-fg"
              onClick={() => {
                continueAsGuest()
                nav('/app')
              }}
            >
              Explore as a guest. Nothing is saved to an account.
            </button>
          </motion.div>
        </div>
      </div>

      <aside className="relative z-10 hidden items-center justify-center p-12 lg:flex">
        <div className="w-full max-w-[460px]">
          <p className="headline text-[34px]">Your plan, saved and explained.</p>
          <ul className="m-0 mt-8 flex list-none flex-col gap-3 p-0">
            {[
              { icon: Database, t: 'Saved to your account', d: 'Plans, ratings and progress are stored in a database and load on any device.' },
              { icon: Sparkle, t: 'Every choice has a reason', d: 'See why a topic got its hours before you commit to the week.' },
              { icon: ShieldCheck, t: 'Never overbooked', d: 'Scheduled time is checked against your stated hours, every day and every week.' },
            ].map((f, i) => (
              <motion.li key={f.t} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.15 + i * 0.1, ...spring }} className="card flex gap-4 p-5">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-surface3"><f.icon size={20} /></span>
                <div>
                  <p className="text-[14.5px] font-medium">{f.t}</p>
                  <p className="mt-0.5 text-[13.5px] text-fg2">{f.d}</p>
                </div>
              </motion.li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  )
}

function Field({ label, id, help, children }: { label: string; id: string; help?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-[13px] font-medium text-fg2">{label}</label>
      {children}
      {help && <p className="text-[12.5px] text-fg3">{help}</p>}
    </div>
  )
}
