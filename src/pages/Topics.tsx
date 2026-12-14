import { ArrowsClockwise } from '@phosphor-icons/react'
import TopicEditor from '../components/TopicEditor'
import TopicSuggest from '../components/TopicSuggest'
import MasteryNotes from '../components/MasteryNotes'
import { enrichTopic } from '../lib/assist'
import { generate, uid } from '../engine/scheduler'
import { newTopic, useActivePlan, useStore } from '../store'

export default function Topics() {
  const plan = useActivePlan()!
  const { patch, regenerate, toast } = useStore()
  return (
    <div className="mx-auto max-w-[1100px]">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="headline text-[34px] md:text-[44px]">Topics</h1>
          <p className="mt-2 max-w-[60ch] text-[15px] text-fg2">Rate how important each topic is in the exam and how well you know it today. Be honest. The planner is only as good as these ratings.</p>
        </div>
        <button className="btn btn-primary" onClick={() => (regenerate(plan.id), toast('Plan rebuilt from your ratings', 'ok'))}>
          <ArrowsClockwise size={16} />Apply to plan
        </button>
      </div>
      <div className="mb-5">
        <TopicSuggest initialGoal={plan.goal?.target ? `${plan.name} ${plan.goal.target}` : plan.name} topics={plan.topics} goalType={plan.goal?.type} onAdd={(ts) => patch(plan.id, (pl) => { pl.topics.push(...ts) })} />
      </div>
      <div className="mb-5">
        <MasteryNotes
          plan={plan}
          onApply={(items) => {
            useStore.getState().snap(plan.id, 'ratings from notes')
            patch(plan.id, (pl) => items.forEach((i) => { const t = pl.topics.find((x) => x.id === i.id); if (t) { t.mastery = i.to; t.credit = 0 } }))
            toast(`${items.length} rating${items.length === 1 ? '' : 's'} updated. Apply to plan to rebuild.`, 'ok', { label: 'Undo', run: useStore.getState().undo })
          }}
        />
      </div>
      <TopicEditor
        onEnrich={async (id) => {
          const e = await enrichTopic(plan, id)
          if (!e) return ''
          useStore.getState().snap(plan.id, 'fill in topic')
          patch(plan.id, (pl) => {
            const t = pl.topics.find((x) => x.id === id)
            if (!t) return
            if (e.importance) t.importance = e.importance
            if (e.tasks.length) t.tasks = e.tasks
            // keep the prerequisite graph acyclic: skip any link whose target already depends on this topic
            const dependsOn = (from: string, target: string, seen = new Set<string>()): boolean => {
              if (from === target) return true
              if (seen.has(from)) return false
              seen.add(from)
              return (pl.topics.find((x) => x.id === from)?.prereqs ?? []).some((p) => dependsOn(p, target, seen))
            }
            for (const p of e.prereqs) if (!t.prereqs.includes(p) && !dependsOn(p, id)) t.prereqs.push(p)
          })
          toast('Topic details filled in', 'ok', { label: 'Undo', run: useStore.getState().undo })
          return e.source === 'ai' ? 'Filled in by AI. Review and edit anything.' : (e.note ?? '')
        }}
        topics={plan.topics}
        onChange={(id, p) => patch(plan.id, (pl) => Object.assign(pl.topics.find((t) => t.id === id)!, p))}
        onAdd={(name) => patch(plan.id, (pl) => pl.topics.push(newTopic(name)))}
        onAddMany={(names) => patch(plan.id, (pl) => names.forEach((n) => pl.topics.push(newTopic(n))))}
        onRemove={(id) => {
          useStore.getState().snap(plan.id, 'remove topic')
          toast('Topic removed', 'info', { label: 'Undo', run: useStore.getState().undo })
          patch(plan.id, (pl) => {
            pl.topics = pl.topics.filter((t) => t.id !== id)
            pl.topics.forEach((t) => (t.prereqs = t.prereqs.filter((p) => p !== id)))
            pl.sessions = pl.sessions.filter((s) => s.topicId !== id)
          })
        }}
      />
    </div>
  )
}

export { generate, uid }
