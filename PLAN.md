# Cadence: build plan

A general-purpose, explainable study planner. The hackathon problem statement (Question 7: programming assessment on 24 Oct 2026) is delivered as a preset plus extra features on top of the general product, not as the whole product.

## Changes you asked for (applied over the first plan)

| # | Change | How it is handled |
|---|---|---|
| 1 | Dark mode is the main theme, light is an optional switch | Dark by default, toggle in the sidebar, persisted |
| 2 | Drag and drop on the dashboard | Dashboard widgets reorder and resize by dragging. The planner, board and unscheduled tray are also drag and drop |
| 3 | Not a single page | Landing, setup, dashboard, planner, board, topics, insights |
| 4 | Colours for where students can plan and where the plan is made | Four semantic session colours (learn, practice, revise, mock) used everywhere. Capacity meters show free vs full days |
| 5 | General use case first, problem statement as extra features | Any subject, any deadline. Presets: Programming Assessment (24 Oct 2026), Mathematics, Biology, Language exam, Custom |
| 6 | Best study planner, interactive, stunning | ElevenLabs-style calm premium surfaces, Linear-style restraint, motion with purpose, command palette |
| 7 | Use UI/UX skills | design-taste-frontend and ui-ux-pro-max applied (Geist, Phosphor icons, one neutral palette, semantic colour only, no em-dashes) |

## Product

1. **Landing**: live preview of the real planner, how prioritising works, sample students.
2. **Setup**: pick a preset, set the exam date, weekday hours, rate each topic.
3. **Dashboard**: draggable bento widgets (countdown, today, readiness, week load, priorities, coach).
4. **Planner**: week calendar, drag sessions between days with capacity checks, unscheduled tray, day load heat strip.
5. **Board**: Kanban of topics (Not started to Exam-ready). Moving a card changes mastery.
6. **Topics**: self-assessment editor (importance, mastery, prerequisites).
7. **Insights**: why each topic was prioritised, availability audit, all sample profiles checked.

## Engine (pure TypeScript, unit tested)

- Priority score = importance x weakness^1.25 x prerequisite boost x time-pressure factor.
- Time pressure rises as the exam nears and concentrates hours on the highest-value topics.
- Hours are allocated by score with a floor and a cap per topic (water-filling), then split into learn, practice and revise by mastery.
- Mock tests are reserved before anything else. A 8% buffer is left unscheduled.
- Placement: learn before practice, interleaved topics, spaced revision, final pass near the exam.
- Triage: when time is short the lowest-scoring topics are deferred, with the reason shown.
- Regenerate keeps done and locked sessions, credits finished minutes, re-plans from today.
- Validator: per-day and per-week availability, window checks, minute accounting. Runs in the UI and in vitest for every sample profile.

## Sample profiles

- **Aisha Rahman**: strong overall, 6 h/week, 6 weeks left, weak on recursion and trees.
- **Rohan Mehta**: beginner, 15 h/week, 6 weeks left.
- **Meera Iyer**: weekends only, 2 weeks left, triage case.

## Coach (AI layer)

Rule-based natural language coach now ("I'm weak at recursion", "only 1 hour on Sunday"). Explanations are generated from the score breakdown so they cannot contradict the numbers. A Claude API hook can be added later behind a user supplied key.

## Open items

- Real LLM call (needs a key, optional).
- Calendar export (.ics), focus timer.
