# Cadence

An explainable study planner. It ranks every topic by mastery, importance and time left, then fills your week without ever scheduling more than the hours you said you have. Built for any subject. A programming assessment preset (24 Oct 2026) and three sample students are included.

## Run it

```bash
npm install
npm run server   # API and SQLite database on http://localhost:3001
npm run dev      # web app on http://localhost:5173 (proxies /api to the server)
```

One process instead: `npm start` builds the app and serves it, with the API, from http://localhost:3001.

Environment (put these in a git-ignored `.env.local`, or set them in the shell): `PORT` (default 3001), `CADENCE_DB` (database file, default `data/cadence.db`), `NODE_ENV=production` adds the `Secure` flag to the session cookie.

### Optional AI topic suggestions

Cadence suggests topics from built-in knowledge with no key. To add a model:

```
AI_PROVIDER=anthropic        # anthropic, gemini, groq, openrouter or openai
AI_API_KEY=your-key
AI_MODEL=claude-haiku-5-5    # optional. For Claude only Haiku models are ever used
AI_DAILY_CAP=400             # optional ceiling on shared-key calls per day
```

Free options: Google Gemini (AI Studio key), Groq and OpenRouter free models. Limits change, so check each provider's console. Visitors can also paste their own key in Settings: it stays in their browser and is never stored on the server. Identical requests are cached for 12 hours, and if the AI is unavailable the built-in suggestions take over.

### Where AI sits on top of the engine

The scheduler and the availability validator never use AI, so plans stay deterministic and provably within your hours. The same optional key powers six advisory layers through `/api/ai/assist`. Each answer is validated against the facts that were sent (topic ids, dates, ranges), and each has a built-in fallback:

| Layer | Where | Built-in fallback |
| --- | --- | --- |
| Plan in plain words | Insights | Score-based explanation |
| Coach for free-form questions | Dashboard | Rule-based coach |
| Ratings from notes | Topics | Rule coach, sentence by sentence |
| Plan review, second opinion | Insights | Rule-based review |
| Settings suggestion | Insights | Rule-based suggestion |
| Fill in a topic | Topics | General practice tasks |

AI never changes the plan by itself: ratings and settings are shown first and applied only on request, with Undo. Mock tests stay the student's choice.

## Test it

```bash
npm test
```

- `src/engine/*.test.ts` covers the planner: the three sample students, edge cases (no topics, no hours, exam today), and a fuzz run over 1000 random plans that checks availability is never exceeded, prerequisites come first, practice follows learning, mock tests land near the exam and revision lands close to it.
- `server/api.test.mjs` boots the real server on a temporary database and checks signup, login, logout, throttling, password change, account deletion, plan validation, isolation between users and static file safety.

## How the planner decides

`score = 100 x importance x weakness^1.25 x prerequisite boost x time pressure`

Hours are shared out by score (more concentrated as the exam nears), capped per topic, split into learn, practice and revise by mastery, placed with prerequisites first and spaced revision close to the exam, with mock tests reserved first and a small buffer left free. When time is short the lowest scoring topics wait, and the app says why. Every number behind a decision is shown on the Insights page.

## Features

- First run: a short getting-started flow (theme and accent, goal, time, topics) with a Skip option. Nothing is pre-filled for a new account, and the three sample students are opt in
- Dashboard with draggable, resizable, hideable cards, plus a daily check-in, study streak, missed-session banner and an all-goals overview
- Several goals at once (exams, interviews, certifications, deadlines, skills) with 17 presets and AI or built-in topic suggestions
- Full calendar: any month, a year at a glance, events that can take study time away, and exam markers for every goal
- Your own session types (for example Past paper or Flashcards) that take a share of practice, learning or revision time
- Appearance: dark by default, light or system, an optional accent that colours the study map (darker means more studied) and the app, compact density, week starting Sunday or Monday
- Planner: week view with drag and drop and live capacity checks, full-run calendar, per-day hours, add and edit sessions
- Board of topics by mastery, topic editor with prerequisites, practice tasks and bulk paste
- Focus timer that ticks the session off, undo for removals, moves and regeneration, keyboard shortcuts (`?`)
- Settings: hours per weekday and per date, rename and recolour session types, longest session, buffer, mock tests, export to calendar (.ics) or JSON
- Accounts with a SQLite database, hashed passwords, httpOnly cookie sessions, throttled logins and per-user data
- Dark by default with a light switch, command palette (Ctrl or Cmd + K), works on phones

## Layout

```
server/index.mjs        API, auth and static hosting (node:sqlite, no extra dependencies)
src/engine/             planner engine, validator, coach, sample data
src/store.ts            state, undo, focus timer, sync to the database
src/pages, components/  the interface
```
