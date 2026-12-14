// Cadence API: accounts, sessions and plan storage in SQLite (node:sqlite, no extra dependencies).
import http from 'node:http'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

// Settings such as the AI key live in .env.local, which is git-ignored. Real environment variables win.
if (!process.env.CADENCE_NO_ENV_FILE) {
  try {
    for (const line of fs.readFileSync(path.join(ROOT, '.env.local'), 'utf8').split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line)
      if (m && !line.trim().startsWith('#') && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
    }
  } catch {
    /* no file is fine */
  }
}
const PORT = Number(process.env.PORT ?? 3001)
const DB_FILE = process.env.CADENCE_DB ?? path.join(ROOT, 'data', 'cadence.db')
fs.mkdirSync(path.dirname(DB_FILE), { recursive: true })

const db = new DatabaseSync(DB_FILE)
db.exec(`
  pragma journal_mode = wal;
  pragma foreign_keys = on;
  create table if not exists users (
    id text primary key, email text unique not null, name text not null,
    hash text not null, salt text not null, created integer not null
  );
  create table if not exists sessions (
    token text primary key, user_id text not null references users(id) on delete cascade, expires integer not null
  );
  create table if not exists plans (
    id text not null, user_id text not null references users(id) on delete cascade,
    data text not null, updated integer not null, primary key (id, user_id)
  );
  create table if not exists prefs (user_id text primary key references users(id) on delete cascade, data text not null);
`)

const SESSION_MS = 30 * 24 * 3600 * 1000
const MAX_PASSWORD = 200
const attempts = new Map()

const hashPassword = (pw, salt) => crypto.scryptSync(pw, salt, 64).toString('hex')
const SECURITY = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
}
const json = (res, code, body, headers = {}) => {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...SECURITY, ...headers })
  res.end(JSON.stringify(body))
}
const cookieOf = (req, name) => {
  const m = (req.headers.cookie ?? '').split(/;\s*/).find((c) => c.startsWith(name + '='))
  return m ? decodeURIComponent(m.slice(name.length + 1)) : null
}
const SECURE = process.env.NODE_ENV === 'production' ? '; Secure' : ''
const setCookie = (token, maxAge) =>
  `cadence_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${SECURE}`

function readBody(req, limit = 1_000_000) {
  return new Promise((resolve, reject) => {
    let size = 0
    let over = false
    const chunks = []
    req.on('data', (c) => {
      if (over) return
      size += c.length
      if (size > limit) {
        over = true
        chunks.length = 0
        reject(new Error('too large'))
      } else chunks.push(c)
    })
    req.on('end', () => {
      try {
        const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}
        // every endpoint expects an object, so null, arrays and bare values are rejected up front
        if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('bad json')
        resolve(body)
      } catch {
        reject(new Error('bad json'))
      }
    })
    req.on('error', reject)
  })
}

function userFrom(req) {
  const token = cookieOf(req, 'cadence_session')
  if (!token) return null
  const row = db.prepare('select u.id, u.name, u.email, s.expires from sessions s join users u on u.id = s.user_id where s.token = ?').get(token)
  if (!row || row.expires < Date.now()) return null
  return { id: row.id, name: row.name, email: row.email }
}

function startSession(res, userId, user) {
  const token = crypto.randomBytes(32).toString('hex')
  db.prepare('insert into sessions (token, user_id, expires) values (?, ?, ?)').run(token, userId, Date.now() + SESSION_MS)
  json(res, 200, { user }, { 'Set-Cookie': setCookie(token, SESSION_MS / 1000) })
}

function throttled(key, limit = 10, windowMs = 10 * 60 * 1000) {
  const now = Date.now()
  const list = (attempts.get(key) ?? []).filter((t) => now - t < windowMs)
  list.push(now)
  attempts.set(key, list)
  return list.length > limit
}

// expired sessions and stale throttle entries are cleared regularly
const sweep = () => {
  db.prepare('delete from sessions where expires < ?').run(Date.now())
  const now = Date.now()
  for (const [k, v] of attempts) if (!v.some((t) => now - t < 3600_000)) attempts.delete(k)
}
sweep()
setInterval(sweep, 3600_000).unref()

const MAX_PLANS = 40

// ---------- optional AI topic suggestions ----------
// A shared key can be set with AI_PROVIDER, AI_API_KEY (and optionally AI_MODEL, AI_BASE_URL).
// Students can also bring their own key per request. Keys are never stored or logged.
const AI_PROVIDERS = new Set(['gemini', 'groq', 'openrouter', 'anthropic', 'openai'])
const AI_DEFAULT_MODEL = {
  gemini: 'gemini-flash-lite-latest',
  groq: 'llama-3.3-70b-versatile',
  openrouter: 'meta-llama/llama-3.3-70b-instruct:free',
  anthropic: 'claude-haiku-5-5',
  openai: 'gpt-4o-mini',
}
const AI_BASE = {
  groq: 'https://api.groq.com/openai/v1',
  openrouter: 'https://openrouter.ai/api/v1',
  openai: process.env.AI_BASE_URL || 'https://api.openai.com/v1',
}
// Claude is only ever used through Haiku, the cheapest model, whatever model name is asked for.
const modelFor = (provider, requested) => {
  if (provider === 'anthropic') return requested && /haiku/i.test(requested) ? requested : AI_DEFAULT_MODEL.anthropic
  return requested || AI_DEFAULT_MODEL[provider]
}
const envAi = () => {
  const provider = process.env.AI_PROVIDER
  const key = process.env.AI_API_KEY
  return provider && key && AI_PROVIDERS.has(provider) ? { provider, key, model: modelFor(provider, process.env.AI_MODEL) } : null
}

// Identical requests are answered from memory for 12 hours, and the shared key has a daily ceiling.
const aiCache = new Map()
const aiInflight = new Map()
const AI_TTL = 12 * 3600_000
const SHARED_DAILY_CAP = Number(process.env.AI_DAILY_CAP ?? 400)
let sharedDay = { day: '', n: 0 }
const cacheKey = (cfg, goal, existing, count, type) =>
  crypto.createHash('sha1').update(JSON.stringify([cfg.provider, cfg.model, goal.toLowerCase().replace(/\s+/g, ' '), [...existing].map((x) => x.toLowerCase()).sort(), count, type ?? ''])).digest('hex')

const AI_SYSTEM =
  'You are a study planning assistant. Reply with JSON only, in this shape: {"topics":[{"name":string,"importance":1-5,"prereqs":[string],"tasks":[string]}]}. ' +
  'Topics must be specific, non-overlapping and ordered from foundational to advanced, each 3 to 60 characters. importance is how heavily the subject is usually examined. ' +
  'prereqs lists names of other topics in your list or in the student existing list that should be learned first, or an empty array. tasks is at most 2 practice tasks of under 12 words each. Keep the whole reply compact. ' +
  'Never repeat topics the student already has. Do not include anything except the JSON.'

async function callModel(cfg, userText, maxTokens = 1000, system = AI_SYSTEM) {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 25_000)
  try {
    let url
    let init
    if (cfg.provider === 'gemini') {
      url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent`
      init = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cfg.key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: userText }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.4, maxOutputTokens: maxTokens },
        }),
      }
    } else if (cfg.provider === 'anthropic') {
      url = 'https://api.anthropic.com/v1/messages'
      init = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': cfg.key, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model: cfg.model, max_tokens: maxTokens, thinking: { type: 'disabled' }, system, messages: [{ role: 'user', content: userText }] }),
      }
    } else {
      url = `${AI_BASE[cfg.provider]}/chat/completions`
      init = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.key}` },
        body: JSON.stringify({ model: cfg.model, temperature: 0.4, max_tokens: maxTokens, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: system }, { role: 'user', content: userText }] }),
      }
    }
    const res = await fetch(url, { ...init, signal: ctl.signal })
    const text = await res.text()
    if (!res.ok) {
      const code = res.status
      let detail = ''
      try {
        const m = JSON.parse(text)
        detail = String(m?.error?.message ?? m?.error ?? '').replace(/\s+/g, ' ').slice(0, 140)
      } catch {}
      const err = new Error(code === 401 || code === 403 ? 'The AI key was rejected. Check that it is correct and allowed to use this model.' : code === 429 ? 'The AI provider rate limit was reached. Try again in a minute.' : code === 404 ? 'That model was not found. Try a different model name.' : `The AI provider returned an error${detail ? `: ${detail}` : '.'}`)
      err.status = code === 401 || code === 403 ? 424 : code === 429 ? 429 : 502
      throw err
    }
    const data = JSON.parse(text)
    if (cfg.provider === 'gemini') return data?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? ''
    if (cfg.provider === 'anthropic') return data?.content?.map((c) => c.text ?? '').join('') ?? ''
    return data?.choices?.[0]?.message?.content ?? ''
  } catch (e) {
    if (e.name === 'AbortError') {
      const err = new Error('The AI provider took too long to answer.')
      err.status = 504
      throw err
    }
    if (e.status) throw e
    const err = new Error('Could not reach the AI provider.')
    err.status = 502
    throw err
  } finally {
    clearTimeout(timer)
  }
}

/** Accept only well formed topics, clipped to sensible sizes. Model output is never trusted as is. */
function cleanTopics(text, existing, count) {
  let raw = String(text).trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim()
  const a = raw.indexOf('{')
  const b = raw.lastIndexOf('}')
  if (a >= 0 && b > a) raw = raw.slice(a, b + 1)
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    // a reply cut off by the token limit: keep the topics that are complete
    const cut = raw.lastIndexOf('},')
    try {
      parsed = cut > 0 ? JSON.parse(raw.slice(0, cut + 1) + ']}') : null
    } catch {
      parsed = null
    }
    if (!parsed) return []
  }
  const list = Array.isArray(parsed) ? parsed : parsed?.topics
  if (!Array.isArray(list)) return []
  const norm = (x) => String(x).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  const seen = new Set(existing.map(norm))
  const out = []
  for (const t of list) {
    if (!t || typeof t.name !== 'string') continue
    const name = t.name.replace(/\s+/g, ' ').trim().slice(0, 80)
    if (name.length < 3 || seen.has(norm(name))) continue
    seen.add(norm(name))
    const importance = Math.min(5, Math.max(1, Math.round(Number(t.importance) || 3)))
    const prereqs = Array.isArray(t.prereqs) ? t.prereqs.filter((p) => typeof p === 'string').map((p) => p.trim().slice(0, 80)).filter(Boolean).slice(0, 4) : []
    const tasks = Array.isArray(t.tasks) ? t.tasks.filter((p) => typeof p === 'string').map((p) => p.trim().slice(0, 160)).filter(Boolean).slice(0, 3) : []
    out.push({ name, importance, prereqs, tasks })
    if (out.length >= count) break
  }
  return out
}

// ---------- AI assist: explanations, coach, mastery, review, settings and topic details ----------
// The planning engine stays in charge. These tasks only read its numbers and answer with advice or
// proposed changes. Every reply is checked against the facts that were sent, so the model can not
// name a topic, date or setting that is not in the request.
const ASSIST_RULES =
  ' Reply with JSON only and nothing else. Use only the facts you are given and never invent topics, numbers or dates. Keep a warm, plain tone for a student.'
const clip = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')
const parseObject = (text) => {
  let raw = String(text).trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim()
  const a = raw.indexOf('{')
  const b = raw.lastIndexOf('}')
  if (a >= 0 && b > a) raw = raw.slice(a, b + 1)
  try {
    const o = JSON.parse(raw)
    return o && typeof o === 'object' && !Array.isArray(o) ? o : null
  } catch {
    return null
  }
}
const topicList = (ctx) =>
  (Array.isArray(ctx.topics) ? ctx.topics : [])
    .filter((t) => t && typeof t.id === 'string' && typeof t.name === 'string')
    .slice(0, 60)
const validDate = (d) => DATE.test(d) && !Number.isNaN(Date.parse(d + 'T00:00:00Z')) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d
const masteryList = (arr, topics, withReason) => {
  const byId = new Map(topics.map((t) => [t.id, t]))
  const out = []
  for (const m of Array.isArray(arr) ? arr : []) {
    const t = m && byId.get(m.id)
    const value = Math.round(Number(m?.value))
    if (!t || !(value >= 1 && value <= 5) || out.some((o) => o.id === t.id)) continue
    out.push({ id: t.id, value, ...(withReason ? { reason: clip(m.reason, 140) } : {}) })
  }
  return out.slice(0, 40)
}

const ASSIST = {
  explain: {
    maxTokens: 900,
    system:
      'You explain a study plan to a student. Input JSON has a headline and topics with rank, share (percent of study time), minutes, mastery and importance (1-5) and short facts. ' +
      'Shape: {"summary": 2 to 4 sentences on what the plan focuses on and why, "topics":[{"name": exact topic name from the input, "text": 1 or 2 sentences}]}. Cover at most 8 topics, the highest ranked first.' + ASSIST_RULES,
    clean(text, ctx) {
      const o = parseObject(text)
      if (!o) return null
      const names = new Map((Array.isArray(ctx.topics) ? ctx.topics : []).filter((t) => t && typeof t.name === 'string').map((t) => [t.name.toLowerCase(), t.name]))
      const topics = (Array.isArray(o.topics) ? o.topics : [])
        .map((t) => ({ name: names.get(clip(t?.name, 80).toLowerCase()), text: clip(t?.text, 280) }))
        .filter((t) => t.name && t.text)
        .slice(0, 8)
      const summary = clip(o.summary, 700)
      return summary ? { summary, topics } : null
    },
  },
  coach: {
    maxTokens: 500,
    system:
      'You are a study coach. The student writes a message. Input JSON has message, today (YYYY-MM-DD) and topics with id, name and mastery (1 new to 5 exam ready). ' +
      'Shape: {"reply": 1 to 3 sentences answering them, "mastery":[{"id": topic id from the input, "value": 1-5}], "weekly": null or {"day": 0 Monday to 6 Sunday, "hours": number} for a standing change, "override": null or {"date": YYYY-MM-DD on or after today, "hours": number} for one date}. ' +
      'Change mastery by one step when the student reports a quiz score, or says a topic felt hard or easy. Change hours only when they clearly state them. For a question or advice request, leave mastery empty and weekly and override null, and just answer from the topic list.' + ASSIST_RULES,
    clean(text, ctx) {
      const o = parseObject(text)
      if (!o) return null
      const topics = topicList(ctx)
      const hours = (h) => {
        const n = Number(h)
        return Number.isFinite(n) && n >= 0 && n <= 16 ? Math.round(n * 4) / 4 : null
      }
      const mastery = masteryList(o.mastery, topics, false)
      const day = Math.round(Number(o.weekly?.day))
      const wh = hours(o.weekly?.hours)
      const weekly = day >= 0 && day <= 6 && wh !== null ? { day, hours: wh } : null
      const od = typeof o.override?.date === 'string' ? o.override.date : ''
      const oh = hours(o.override?.hours)
      const today = typeof ctx.today === 'string' ? ctx.today : ''
      const override = validDate(od) && oh !== null && (!validDate(today) || (od >= today && Date.parse(od) - Date.parse(today) < 400 * 86400_000)) ? { date: od, hours: oh } : null
      const reply = clip(o.reply, 500)
      return reply || mastery.length || weekly || override ? { reply, mastery, weekly, override } : null
    },
  },
  mastery: {
    maxTokens: 900,
    system:
      'A student wrote notes about how their study is going, maybe quiz scores or things they found hard or easy. Input JSON has notes and topics with id, name and current mastery (1 new to 5 exam ready). ' +
      'Shape: {"mastery":[{"id": topic id from the input, "value": 1-5 suggested rating, "reason": under 20 words quoting what in the notes supports it}]}. ' +
      'Include only topics the notes clearly speak about, and only where your rating differs from the current one. Move ratings by at most 2 steps.' + ASSIST_RULES,
    clean(text, ctx) {
      const o = parseObject(text)
      if (!o) return null
      const topics = topicList(ctx)
      const cur = new Map(topics.map((t) => [t.id, Math.round(Number(t.mastery))]))
      const list = masteryList(o.mastery, topics, true).filter((m) => m.value !== cur.get(m.id))
      return { mastery: list }
    },
  },
  critique: {
    maxTokens: 700,
    system:
      'You review a finished study plan like a careful tutor. Input JSON has goal, daysLeft, readiness (0-100), findings (checks already made by rules), topics with mastery, importance, plannedMinutes, deferred, weeks with scheduled and capacity minutes, and mocks. ' +
      'Shape: {"items":[{"level":"warn" or "info","text": one specific point under 40 words}]}. Give 2 to 5 items. Point out risks or imbalances the findings missed. You may only advise; you can not change the plan.' + ASSIST_RULES,
    clean(text) {
      const o = parseObject(text)
      if (!o || !Array.isArray(o.items)) return null
      const items = o.items
        .map((i) => ({ level: i?.level === 'warn' ? 'warn' : 'info', text: clip(i?.text, 300) }))
        .filter((i) => i.text)
        .slice(0, 5)
      return items.length ? { items } : null
    },
  },
  tweaks: {
    maxTokens: 400,
    system:
      'A student wants their planner settings checked against how the schedule is going. Do not assume the week was hard; judge only from the stats. Input JSON has prefs (maxSession minutes, bufferPct percent of time left unscheduled, mocks true or false) and stats (missedPct, doneOnTimePct, sessionsPerDay, status). ' +
      'Shape: {"prefs":{"maxSession": one of 30, 45, 60, 90, 120, "bufferPct": 0 to 30, "mocks": true or false}, "reason": 1 or 2 sentences}. Only change what the stats justify. Missing many sessions suggests shorter sessions and a larger buffer. Always return mocks exactly as given.' + ASSIST_RULES,
    clean(text, ctx) {
      const o = parseObject(text)
      if (!o?.prefs || typeof o.prefs !== 'object') return null
      const cur = ctx.prefs ?? {}
      const sizes = [30, 45, 60, 90, 120]
      const asked = Number(o.prefs.maxSession)
      const maxSession = Number.isFinite(asked) ? sizes.reduce((a, b) => (Math.abs(b - asked) < Math.abs(a - asked) ? b : a)) : Number(cur.maxSession) || 60
      const buf = Number(o.prefs.bufferPct)
      const bufferPct = Number.isFinite(buf) ? Math.min(30, Math.max(0, Math.round(buf))) : Number(cur.bufferPct) || 8
      // mock tests are the student's own choice: advice may tune session length and buffer only
      const mocks = cur.mocks !== false
      const reason = clip(o.reason, 320)
      return reason ? { prefs: { maxSession, bufferPct, mocks }, reason } : null
    },
  },
  enrich: {
    maxTokens: 500,
    system:
      'Fill in the details of one study topic. Input JSON has topic (name), goal (what the student is preparing for) and others (existing topics with id and name). ' +
      'Shape: {"importance": 1-5 for how heavily it is usually assessed, "prereqs":[ids from others that should be learned first, may be empty], "tasks":[2 or 3 concrete practice tasks under 15 words each]}.' + ASSIST_RULES,
    clean(text, ctx) {
      const o = parseObject(text)
      if (!o) return null
      const imp = Math.round(Number(o.importance))
      const others = topicList({ topics: ctx.others })
      const ids = new Set(others.map((t) => t.id))
      const prereqs = [...new Set((Array.isArray(o.prereqs) ? o.prereqs : []).filter((p) => typeof p === 'string' && ids.has(p)))].slice(0, 4)
      const tasks = (Array.isArray(o.tasks) ? o.tasks : []).map((t) => clip(t, 160)).filter(Boolean).slice(0, 3)
      if (!(imp >= 1 && imp <= 5) && !tasks.length) return null
      return { importance: imp >= 1 && imp <= 5 ? imp : null, prereqs, tasks }
    },
  },
}

/** Works out which key to use for an AI request, or says why not. Shared by every AI endpoint. */
function aiAccess(req, bucket, perHour) {
  const byoKey = req.headers['x-ai-key']
  const byoProvider = req.headers['x-ai-provider']
  const byoModel = req.headers['x-ai-model']
  if (byoKey) {
    if (typeof byoKey !== 'string' || byoKey.length < 8 || byoKey.length > 300 || /\s/.test(byoKey)) return { fail: [400, 'That API key does not look right.'] }
    if (typeof byoProvider !== 'string' || !AI_PROVIDERS.has(byoProvider)) return { fail: [400, 'Choose a supported AI provider.'] }
    if (byoModel && (typeof byoModel !== 'string' || !/^[\w.\-:/]{1,80}$/.test(byoModel))) return { fail: [400, 'That model name is not valid.'] }
    if (throttled(`${bucket}byo|${req.socket.remoteAddress}`, perHour * 3, 3600_000)) return { fail: [429, 'Too many AI requests this hour. Try again later.'] }
    return { cfg: { provider: byoProvider, key: byoKey, model: modelFor(byoProvider, byoModel) }, shared: false }
  }
  const cfg = envAi()
  if (!cfg) return { fail: [503, 'AI is not set up on this server.'] }
  const who = userFrom(req)
  if (!who) return { fail: [401, 'Log in to use the shared AI key, or add your own key in Settings.'] }
  if (throttled(`${bucket}|${who.id}`, perHour, 3600_000)) return { fail: [429, 'Too many AI requests this hour. Try again later.'] }
  return { cfg, shared: true }
}
const DATE = /^\d{4}-\d{2}-\d{2}$/
function validPlan(b, id) {
  if (!b || typeof b !== 'object' || b.id !== id) return 'Invalid plan.'
  if (typeof b.name !== 'string' || b.name.length > 120) return 'Invalid plan name.'
  if (!DATE.test(b.examDate ?? '') || !DATE.test(b.today ?? '') || !DATE.test(b.start ?? '')) return 'Invalid dates.'
  if (!Array.isArray(b.weekly) || b.weekly.length !== 7 || b.weekly.some((h) => typeof h !== 'number' || h < 0 || h > 24)) return 'Invalid weekly hours.'
  if (!Array.isArray(b.topics) || b.topics.length > 120 || !Array.isArray(b.sessions) || b.sessions.length > 6000) return 'Plan is too large.'
  if (b.topics.some((t) => !t || typeof t.id !== 'string' || typeof t.name !== 'string' || t.name.length > 200 || !Array.isArray(t.prereqs ?? []))) return 'Invalid topics.'
  if (b.sessions.some((s) => !s || typeof s.id !== 'string' || !DATE.test(s.date ?? '') || typeof s.minutes !== 'number' || s.minutes < 0 || s.minutes > 1440)) return 'Invalid sessions.'
  if (b.events !== undefined && (!Array.isArray(b.events) || b.events.length > 500)) return 'Too many events.'
  if (b.customKinds !== undefined && (!Array.isArray(b.customKinds) || b.customKinds.length > 12)) return 'Too many session types.'
  return null
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.json': 'application/json', '.png': 'image/png' }

function serveStatic(req, res) {
  const dist = path.join(ROOT, 'dist')
  if (!fs.existsSync(dist)) return json(res, 404, { error: 'No build found. Run npm run build, or use npm run dev.' })
  let rel
  try {
    rel = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  } catch {
    return json(res, 400, { error: 'Bad request path.' })
  }
  let file = path.join(dist, rel)
  if (!file.startsWith(dist) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(dist, 'index.html')
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream' })
  fs.createReadStream(file).pipe(res)
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  const p = url.pathname
  try {
    if (!p.startsWith('/api/')) return serveStatic(req, res)

    if (p === '/api/health') {
      let dbOk = false
      try {
        dbOk = db.prepare('select 1 as ok').get().ok === 1
      } catch {}
      return json(res, dbOk ? 200 : 503, { ok: dbOk, db: dbOk, ai: envAi()?.provider ?? null })
    }

    if (p === '/api/signup' && req.method === 'POST') {
      if (throttled(`signup|${req.socket.remoteAddress}`, Number(process.env.SIGNUP_LIMIT ?? 15), 3600_000)) return json(res, 429, { error: 'Too many sign ups from this connection. Try again later.' })
      const { name, email, password } = await readBody(req)
      const n = String(name ?? '').trim()
      const e = String(email ?? '').trim().toLowerCase()
      if (!n || n.length > 60) return json(res, 400, { error: 'Enter your name (up to 60 characters).' })
      if (!EMAIL.test(e)) return json(res, 400, { error: 'Enter a valid email address.' })
      if (String(password ?? '').length < 8) return json(res, 400, { error: 'Use a password with at least 8 characters.' })
      if (String(password).length > MAX_PASSWORD) return json(res, 400, { error: `Use a password of at most ${MAX_PASSWORD} characters.` })
      if (db.prepare('select 1 from users where email = ?').get(e)) return json(res, 409, { error: 'An account with this email already exists. Try logging in.' })
      const id = crypto.randomUUID()
      const salt = crypto.randomBytes(16).toString('hex')
      db.prepare('insert into users (id, email, name, hash, salt, created) values (?, ?, ?, ?, ?, ?)').run(id, e, n, hashPassword(String(password), salt), salt, Date.now())
      return startSession(res, id, { id, name: n, email: e })
    }

    if (p === '/api/login' && req.method === 'POST') {
      const { email, password } = await readBody(req)
      const e = String(email ?? '').trim().toLowerCase()
      if (throttled(`${req.socket.remoteAddress}|${e}`)) return json(res, 429, { error: 'Too many attempts. Wait a few minutes and try again.' })
      const row = db.prepare('select * from users where email = ?').get(e)
      const bad = () => json(res, 401, { error: 'Email or password is incorrect.' })
      if (String(password ?? '').length > MAX_PASSWORD) return bad()
      if (!row) {
        // spend the same time as a real check so the response does not reveal whether the email exists
        hashPassword(String(password ?? ''), '0'.repeat(32))
        return bad()
      }
      const a = Buffer.from(hashPassword(String(password ?? ''), row.salt), 'hex')
      const b = Buffer.from(row.hash, 'hex')
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return bad()
      return startSession(res, row.id, { id: row.id, name: row.name, email: row.email })
    }

    if (p === '/api/logout' && req.method === 'POST') {
      const token = cookieOf(req, 'cadence_session')
      if (token) db.prepare('delete from sessions where token = ?').run(token)
      return json(res, 200, { ok: true }, { 'Set-Cookie': setCookie('', 0) })
    }

    if (p === '/api/ai/status' && req.method === 'GET') {
      const e = envAi()
      return json(res, 200, { provider: e?.provider ?? null, model: e?.model })
    }

    if (p === '/api/ai/topics' && req.method === 'POST') {
      const body = await readBody(req, 40_000)
      const goal = String(body.goal ?? '').trim()
      const existing = Array.isArray(body.existing) ? body.existing.filter((x) => typeof x === 'string').map((x) => x.slice(0, 80)).slice(0, 60) : []
      const count = Math.min(15, Math.max(1, Math.round(Number(body.count) || 10)))
      if (goal.length < 2 || goal.length > 200) return json(res, 400, { error: 'Describe your goal in a few words.' })
      const byoKey = req.headers['x-ai-key']
      const byoProvider = req.headers['x-ai-provider']
      const byoModel = req.headers['x-ai-model']
      let cfg
      if (byoKey) {
        if (typeof byoKey !== 'string' || byoKey.length < 8 || byoKey.length > 300 || /\s/.test(byoKey)) return json(res, 400, { error: 'That API key does not look right.' })
        if (typeof byoProvider !== 'string' || !AI_PROVIDERS.has(byoProvider)) return json(res, 400, { error: 'Choose a supported AI provider.' })
        if (byoModel && (typeof byoModel !== 'string' || !/^[\w.\-:/]{1,80}$/.test(byoModel))) return json(res, 400, { error: 'That model name is not valid.' })
        cfg = { provider: byoProvider, key: byoKey, model: modelFor(byoProvider, byoModel) }
        if (throttled(`aibyo|${req.socket.remoteAddress}`, 60, 3600_000)) return json(res, 429, { error: 'Too many suggestions this hour. Try again later.' })
      } else {
        cfg = envAi()
        if (!cfg) return json(res, 503, { error: 'AI suggestions are not set up on this server.' })
        const who = userFrom(req)
        if (!who) return json(res, 401, { error: 'Log in to use the shared AI key, or add your own key in Settings.' })
        if (throttled(`ai|${who.id}`, 20, 3600_000)) return json(res, 429, { error: 'Too many suggestions this hour. Try again later.' })
      }
      const type = typeof body.type === 'string' ? body.type.slice(0, 30) : undefined
      const ck = cacheKey(cfg, goal, existing, count, type)
      const hit = aiCache.get(ck)
      if (hit && Date.now() - hit.at < AI_TTL) return json(res, 200, { topics: hit.topics, cached: true })
      if (!byoKey) {
        const today = new Date().toISOString().slice(0, 10)
        if (sharedDay.day !== today) sharedDay = { day: today, n: 0 }
        if (sharedDay.n >= SHARED_DAILY_CAP) return json(res, 429, { error: 'The shared AI has reached its limit for today. Built-in suggestions still work.' })
        sharedDay.n++
      }
      try {
        let pending = aiInflight.get(ck)
        if (!pending) {
          pending = callModel(cfg, JSON.stringify({ goal, goalType: type, existing, count }), Math.min(1800, 250 + count * 100)).finally(() => aiInflight.delete(ck))
          aiInflight.set(ck, pending)
        }
        const text = await pending
        const topics = cleanTopics(text, existing, count)
        if (!topics.length) return json(res, 502, { error: 'The AI answered, but not with usable topics. Try rewording your goal.' })
        aiCache.set(ck, { topics, at: Date.now() })
        if (aiCache.size > 300) aiCache.delete(aiCache.keys().next().value)
        return json(res, 200, { topics })
      } catch (e) {
        return json(res, e.status ?? 502, { error: e.message })
      }
    }

    if (p === '/api/ai/assist' && req.method === 'POST') {
      const body = await readBody(req, 40_000)
      const task = typeof body.task === 'string' && Object.hasOwn(ASSIST, body.task) ? ASSIST[body.task] : null
      if (!task) return json(res, 400, { error: 'Unknown AI task.' })
      const ctx = body.context
      if (!ctx || typeof ctx !== 'object' || Array.isArray(ctx)) return json(res, 400, { error: 'Missing context.' })
      const access = aiAccess(req, 'aia', 40)
      if (access.fail) return json(res, access.fail[0], { error: access.fail[1] })
      const { cfg, shared } = access
      const ck = crypto.createHash('sha1').update(JSON.stringify([cfg.provider, cfg.model, body.task, ctx])).digest('hex')
      const hit = aiCache.get(ck)
      if (hit && Date.now() - hit.at < AI_TTL) return json(res, 200, { result: hit.result, cached: true })
      if (shared) {
        const today = new Date().toISOString().slice(0, 10)
        if (sharedDay.day !== today) sharedDay = { day: today, n: 0 }
        if (sharedDay.n >= SHARED_DAILY_CAP) return json(res, 429, { error: 'The shared AI has reached its limit for today. Built-in answers still work.' })
        sharedDay.n++
      }
      try {
        let pending = aiInflight.get(ck)
        if (!pending) {
          pending = callModel(cfg, JSON.stringify(ctx), task.maxTokens, task.system).finally(() => aiInflight.delete(ck))
          aiInflight.set(ck, pending)
        }
        const result = task.clean(await pending, ctx)
        if (!result) return json(res, 502, { error: 'The AI answered, but not in a usable way.' })
        aiCache.set(ck, { result, at: Date.now() })
        if (aiCache.size > 300) aiCache.delete(aiCache.keys().next().value)
        return json(res, 200, { result })
      } catch (e) {
        return json(res, e.status ?? 502, { error: e.message })
      }
    }

    const user = userFrom(req)
    if (p === '/api/me' && !user) return json(res, 200, { user: null })
    if (!user) return json(res, 401, { error: 'Not signed in.' })

    if (p === '/api/me' && req.method === 'GET') {
      const prefs = db.prepare('select data from prefs where user_id = ?').get(user.id)
      const plans = db.prepare('select data from plans where user_id = ? order by updated desc').all(user.id).map((r) => JSON.parse(r.data))
      return json(res, 200, { user, prefs: prefs ? JSON.parse(prefs.data) : null, plans })
    }

    const m = p.match(/^\/api\/plans\/([\w-]{1,64})$/)
    if (m && req.method === 'PUT') {
      const body = await readBody(req, 800_000)
      const bad = validPlan(body, m[1])
      if (bad) return json(res, 400, { error: bad })
      const exists = db.prepare('select 1 from plans where id = ? and user_id = ?').get(m[1], user.id)
      if (!exists && db.prepare('select count(*) c from plans where user_id = ?').get(user.id).c >= MAX_PLANS) return json(res, 409, { error: `You can keep up to ${MAX_PLANS} plans.` })
      db.prepare('insert into plans (id, user_id, data, updated) values (?, ?, ?, ?) on conflict(id, user_id) do update set data = excluded.data, updated = excluded.updated').run(m[1], user.id, JSON.stringify(body), Date.now())
      return json(res, 200, { ok: true })
    }
    if (m && req.method === 'DELETE') {
      db.prepare('delete from plans where id = ? and user_id = ?').run(m[1], user.id)
      return json(res, 200, { ok: true })
    }

    if (p === '/api/password' && req.method === 'POST') {
      const { current, next } = await readBody(req)
      if (String(next ?? '').length < 8) return json(res, 400, { error: 'Use a new password with at least 8 characters.' })
      if (String(next).length > MAX_PASSWORD || String(current ?? '').length > MAX_PASSWORD) return json(res, 400, { error: `Passwords can be at most ${MAX_PASSWORD} characters.` })
      if (throttled(`pw|${user.id}`, 8)) return json(res, 429, { error: 'Too many attempts. Wait a few minutes.' })
      const row = db.prepare('select * from users where id = ?').get(user.id)
      const a = Buffer.from(hashPassword(String(current ?? ''), row.salt), 'hex')
      const b = Buffer.from(row.hash, 'hex')
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return json(res, 401, { error: 'Your current password is not correct.' })
      const salt = crypto.randomBytes(16).toString('hex')
      db.prepare('update users set hash = ?, salt = ? where id = ?').run(hashPassword(String(next), salt), salt, user.id)
      const keep = cookieOf(req, 'cadence_session')
      db.prepare('delete from sessions where user_id = ? and token != ?').run(user.id, keep)
      return json(res, 200, { ok: true })
    }

    if (p === '/api/account' && req.method === 'DELETE') {
      const { password } = await readBody(req)
      if (throttled(`del|${user.id}`, 5)) return json(res, 429, { error: 'Too many attempts. Wait a few minutes.' })
      const row = db.prepare('select * from users where id = ?').get(user.id)
      const a = Buffer.from(hashPassword(String(password ?? ''), row.salt), 'hex')
      const b = Buffer.from(row.hash, 'hex')
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return json(res, 401, { error: 'That password is not correct.' })
      db.prepare('delete from plans where user_id = ?').run(user.id)
      db.prepare('delete from prefs where user_id = ?').run(user.id)
      db.prepare('delete from sessions where user_id = ?').run(user.id)
      db.prepare('delete from users where id = ?').run(user.id)
      return json(res, 200, { ok: true }, { 'Set-Cookie': setCookie('', 0) })
    }

    if (p === '/api/prefs' && req.method === 'PUT') {
      const body = await readBody(req, 50_000)
      db.prepare('insert into prefs (user_id, data) values (?, ?) on conflict(user_id) do update set data = excluded.data').run(user.id, JSON.stringify(body))
      return json(res, 200, { ok: true })
    }

    return json(res, 404, { error: 'Not found.' })
  } catch (err) {
    const msg = String(err?.message ?? err)
    if (msg === 'too large') return json(res, 413, { error: 'Request too large.' }, { Connection: 'close' })
    if (msg === 'bad json') return json(res, 400, { error: 'Invalid request.' })
    console.error(err)
    return json(res, 500, { error: 'Something went wrong on the server.' })
  }
})

server.listen(PORT, () => console.log(`Cadence API on http://localhost:${PORT} (db: ${DB_FILE})`))
