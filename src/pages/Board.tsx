import { useState } from 'react'
import { DndContext, DragOverlay, KeyboardSensor, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { fmtMin } from '../engine/dates'
import type { TopicAnalysis } from '../engine/types'
import { Dots } from '../components/ui'
import { useDerived } from '../lib/derived'
import { useActivePlan, useStore } from '../store'

const STAGES = [
  { n: 1, name: 'Not started', hint: 'New to you' },
  { n: 2, name: 'Learning', hint: 'Shaky' },
  { n: 3, name: 'Practising', hint: 'Getting there' },
  { n: 4, name: 'Revising', hint: 'Solid' },
  { n: 5, name: 'Exam ready', hint: 'Keep it warm' },
]

export default function Board() {
  const plan = useActivePlan()!
  const { alloc } = useDerived(plan)
  const { setMastery, toast } = useStore()
  const [active, setActive] = useState<TopicAnalysis | null>(null)
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 170, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  )
  const onEnd = (e: DragEndEvent) => {
    setActive(null)
    if (!e.over) return
    const stage = Number(String(e.over.id).slice(2))
    const id = String(e.active.id).slice(2)
    const t = plan.topics.find((x) => x.id === id)
    if (!t || t.mastery === stage) return
    setMastery(plan.id, id, stage)
    toast(`${t.name} moved to ${STAGES[stage - 1].name}. Regenerate to re-balance your hours.`, 'ok')
  }
  return (
    <div className="mx-auto max-w-[1400px]">
      <h1 className="headline text-[34px] md:text-[44px]">Board</h1>
      <p className="mb-6 mt-2 max-w-[62ch] text-[15px] text-fg2">Drag a topic to the column that matches how well you know it. Your mastery rating changes with it, and the next plan follows.</p>
      <DndContext sensors={sensors} onDragStart={(e) => setActive(alloc.byId[String(e.active.id).slice(2)] ?? null)} onDragEnd={onEnd} onDragCancel={() => setActive(null)}>
        <div className="scroll-thin grid auto-cols-[250px] grid-flow-col gap-3 overflow-x-auto pb-3 xl:auto-cols-auto xl:grid-flow-row xl:grid-cols-5">
          {STAGES.map((s) => (
            <Column key={s.n} stage={s} items={alloc.analyses.filter((a) => a.topic.mastery === s.n)} activeId={active?.topic.id} />
          ))}
        </div>
        <DragOverlay>
          {active && (
            <div className="card w-[240px] p-3.5 text-[13.5px] font-medium" style={{ transform: 'rotate(-2deg)', boxShadow: '0 28px 60px -16px rgb(0 0 0 / .7)' }}>
              {active.topic.name}
            </div>
          )}
        </DragOverlay>
      </DndContext>
    </div>
  )
}

function Column({ stage, items, activeId }: { stage: (typeof STAGES)[number]; items: TopicAnalysis[]; activeId?: string }) {
  const { setNodeRef, isOver } = useDroppable({ id: `c:${stage.n}` })
  return (
    <section
      ref={setNodeRef}
      aria-label={stage.name}
      className="flex min-h-[360px] flex-col rounded-[22px] border p-2.5"
      style={{ background: 'var(--bg-2)', borderColor: isOver ? 'var(--fg-2)' : 'var(--line)', transition: 'border-color .15s ease' }}
    >
      <div className="mb-3 flex items-center justify-between px-2 pt-1.5">
        <div>
          <h2 className="text-[13.5px] font-medium">{stage.name}</h2>
          <p className="text-[11.5px] text-fg3">{stage.hint}</p>
        </div>
        <span className="chip num" style={{ height: 22 }}>{items.length}</span>
      </div>
      <div className="flex flex-1 flex-col gap-2">
        {items.map((a) => (
          <TopicCard key={a.topic.id} a={a} hidden={activeId === a.topic.id} />
        ))}
        {items.length === 0 && <p className="m-auto px-4 text-center text-[12.5px] text-fg3">Drop a topic here</p>}
      </div>
    </section>
  )
}

function TopicCard({ a, hidden }: { a: TopicAnalysis; hidden: boolean }) {
  const { attributes, listeners, setNodeRef } = useDraggable({ id: `b:${a.topic.id}` })
  return (
    <div ref={setNodeRef} {...attributes} {...listeners} className="card cursor-grab p-3.5 active:cursor-grabbing" style={{ opacity: hidden ? 0.25 : 1 }}>
      <p className="text-[13.5px] font-medium leading-snug">{a.topic.name}</p>
      <div className="mt-2">
        <Dots value={a.topic.importance} label="Importance" tone="var(--fg-2)" cell={16} />
      </div>
      <p className="num mt-1 text-[11.5px] leading-snug text-fg3">
        rank {a.rank}, score {a.score.toFixed(0)}
        <br />
        {a.deferred ? 'waiting for time' : `${fmtMin(a.learn + a.practice + a.revise)} planned`}
      </p>
    </div>
  )
}
