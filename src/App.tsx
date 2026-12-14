import { lazy, Suspense, useEffect } from 'react'
import { HashRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom'
import Shell from './components/Shell'
import Landing from './pages/Landing'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import { startSync } from './lib/sync'
import { useStore } from './store'

// heavier or rarely opened pages load on demand
const Setup = lazy(() => import('./pages/Setup'))
const Planner = lazy(() => import('./pages/Planner'))
const Board = lazy(() => import('./pages/Board'))
const Topics = lazy(() => import('./pages/Topics'))
const Insights = lazy(() => import('./pages/Insights'))
const Settings = lazy(() => import('./pages/Settings'))
const CalendarPage = lazy(() => import('./pages/Calendar'))

function Loading() {
  return (
    <div className="mx-auto flex w-full max-w-[900px] flex-col gap-4 py-6" aria-busy="true" aria-label="Loading">
      <div className="skeleton h-10 w-1/3" />
      <div className="skeleton h-40" />
      <div className="skeleton h-40" />
    </div>
  )
}

function Gate() {
  const { user, guest, ready } = useStore()
  if (!ready) {
    return (
      <div className="grid min-h-[100dvh] place-items-center">
        <div className="flex w-[min(360px,80vw)] flex-col gap-3">
          <div className="skeleton h-9 w-1/2" />
          <div className="skeleton h-24" />
          <div className="skeleton h-24" />
        </div>
      </div>
    )
  }
  if (!user && !guest) return <Navigate to="/login" replace />
  return <Outlet />
}

const page = (el: React.ReactNode) => <Suspense fallback={<Loading />}>{el}</Suspense>

export default function App() {
  const bootstrap = useStore((s) => s.bootstrap)
  useEffect(() => {
    startSync()
    void bootstrap()
    const mq = window.matchMedia('(prefers-color-scheme: light)')
    const follow = () => {
      if (useStore.getState().themeMode === 'system') useStore.getState().setAppearance({})
    }
    mq.addEventListener('change', follow)
    return () => mq.removeEventListener('change', follow)
  }, [bootstrap])
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Login />} />
        <Route element={<Gate />}>
          <Route path="/setup" element={page(<Setup />)} />
          <Route path="/app" element={<Shell />}>
            <Route index element={<Dashboard />} />
            <Route path="planner" element={page(<Planner />)} />
            <Route path="calendar" element={page(<CalendarPage />)} />
            <Route path="board" element={page(<Board />)} />
            <Route path="topics" element={page(<Topics />)} />
            <Route path="insights" element={page(<Insights />)} />
            <Route path="settings" element={page(<Settings />)} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  )
}
