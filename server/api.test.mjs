import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createServer } from 'node:http'

const PORT = 3399
const BASE = `http://localhost:${PORT}`
let proc
let dir
let fake
let fakeCalls = 0
const FAKE_PORT = 3398

function client() {
  let cookie = ''
  const call = async (method, url, body, raw) => {
    const res = await fetch(BASE + url, {
      method,
      headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
      body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
    })
    const set = res.headers.get('set-cookie')
    if (set) cookie = set.split(';')[0].endsWith('=') ? '' : set.split(';')[0]
    const text = await res.text()
    let json = {}
    try {
      json = text ? JSON.parse(text) : {}
    } catch {}
    return { status: res.status, json, headers: res.headers }
  }
  return { call, get cookie() { return cookie } }
}

const plan = (id, name = 'Test plan') => ({
  id,
  name,
  subtitle: 'x',
  templateId: 'custom',
  today: '2026-09-01',
  start: '2026-09-01',
  examDate: '2026-10-01',
  weekly: [1, 1, 1, 1, 1, 2, 2],
  overrides: {},
  topics: [{ id: 'a', name: 'A', importance: 3, mastery: 3, prereqs: [], credit: 0 }],
  sessions: [],
  dirty: false,
  generatedAt: 0,
})

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'cadence-'))
  // a stand-in for an OpenAI compatible AI provider
  fake = createServer((req, res) => {
    let body = ''
    req.on('data', (c) => (body += c))
    req.on('end', () => {
      fakeCalls++
      const parsed = JSON.parse(body)
      const system = parsed.messages[0].content
      const user = JSON.parse(parsed.messages[1].content)
      const goal = user.goal ?? user.message ?? user.notes ?? ''
      const reply = (code, payload) => {
        res.writeHead(code, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(payload))
      }
      const say = (obj) => reply(200, { choices: [{ message: { content: JSON.stringify(obj) } }] })
      // assist tasks: replies that are partly wrong on purpose, to prove the server filters them
      if (system.includes('You are a study coach')) {
        if (goal.includes('denied')) return reply(401, { error: 'bad key' })
        return say({ reply: 'Take it slowly.', mastery: [{ id: 'a', value: 9 }, { id: 'ghost', value: 2 }, { id: 'a', value: 2 }], weekly: { day: 9, hours: 2 }, override: { date: '2026-09-03', hours: 99 } })
      }
      if (system.includes('You explain a study plan')) return say({ summary: 'A fine plan.', topics: [{ name: 'A', text: 'Because.' }, { name: 'Not a topic', text: 'x' }] })
      if (system.includes('notes about how their study')) return say({ mastery: [{ id: 'a', value: 1, reason: 'found it hard' }, { id: 'a', value: 3 }] })
      if (system.includes('review a finished study plan')) return say({ items: [{ level: 'warn', text: 'Revise sooner.' }, { level: 'weird', text: '' }] })
      if (system.includes('planner settings checked')) return say({ prefs: { maxSession: 50, bufferPct: 99, mocks: 'yes' }, reason: 'Shorter is easier.' })
      if (system.includes('Fill in the details')) return say({ importance: 12, prereqs: ['b', 'ghost', 7], tasks: ['one', '', 'two', 'three', 'four'] })
      if (goal.includes('denied')) return reply(401, { error: 'bad key' })
      if (goal.includes('ratelimited')) return reply(429, { error: 'slow down' })
      if (goal.includes('garbage')) return reply(200, { choices: [{ message: { content: 'sorry, I cannot do that' } }] })
      const content = JSON.stringify({
        topics: [
          { name: 'Existing topic', importance: 4, prereqs: [] },
          { name: '  Cells   and   membranes  ', importance: 99, prereqs: ['Existing topic', 7, ''], tasks: ['a'.repeat(400), 'two', 3, 'three', 'four'] },
          { name: 'x', importance: 3 },
          { name: 'Genetics', importance: -4, prereqs: 'nope' },
          { name: 'Genetics', importance: 5 },
          { notName: true },
          { name: 'Ecology and the environment in detail and in many places over the long term for everyone', importance: 2 },
        ],
      })
      reply(200, { choices: [{ message: { content: '```json\n' + content + '\n```' } }] })
    })
  })
  await new Promise((r) => fake.listen(FAKE_PORT, r))
  proc = spawn('node', ['server/index.mjs'], {
    env: { ...process.env, PORT: String(PORT), CADENCE_DB: path.join(dir, 't.db'), CADENCE_NO_ENV_FILE: '1', SIGNUP_LIMIT: '1000', AI_PROVIDER: 'openai', AI_API_KEY: 'test-key-123456789', AI_BASE_URL: `http://localhost:${FAKE_PORT}/v1` },
    stdio: 'ignore',
  })
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(BASE + '/api/health')).ok) return
    } catch {}
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error('server did not start')
}, 15000)

afterAll(() => {
  proc?.kill()
  fake?.close()
  try {
    rmSync(dir, { recursive: true, force: true })
  } catch {}
})

describe('auth', () => {
  it('reports no user when logged out without an error status', async () => {
    const c = client()
    const r = await c.call('GET', '/api/me')
    expect(r.status).toBe(200)
    expect(r.json.user).toBeNull()
  })

  it('validates signup input', async () => {
    const c = client()
    expect((await c.call('POST', '/api/signup', { name: '', email: 'a@b.test', password: 'longenough1' })).status).toBe(400)
    expect((await c.call('POST', '/api/signup', { name: 'A', email: 'not-an-email', password: 'longenough1' })).status).toBe(400)
    expect((await c.call('POST', '/api/signup', { name: 'A', email: 'a@b.test', password: 'short' })).status).toBe(400)
    expect((await c.call('POST', '/api/signup', { name: 'x'.repeat(61), email: 'a@b.test', password: 'longenough1' })).status).toBe(400)
  })

  it('rejects malformed JSON and oversized bodies', async () => {
    const c = client()
    expect((await c.call('POST', '/api/login', undefined, '{not json')).status).toBe(400)
    const big = JSON.stringify({ id: 'p', pad: 'x'.repeat(1_200_000) })
    const r = await c.call('POST', '/api/login', undefined, big)
    expect([413, 400]).toContain(r.status)
  })

  it('signs up with an httpOnly cookie, and rejects duplicate emails case-insensitively', async () => {
    const c = client()
    const r = await c.call('POST', '/api/signup', { name: 'Ada', email: 'Ada@Example.test', password: 'correct-horse-1' })
    expect(r.status).toBe(200)
    expect(r.headers.get('set-cookie')).toMatch(/HttpOnly/)
    expect(r.headers.get('set-cookie')).toMatch(/SameSite=Lax/)
    expect(JSON.stringify(r.json)).not.toMatch(/hash|salt|password/)
    expect((await c.call('GET', '/api/me')).json.user.email).toBe('ada@example.test')
    const dup = await client().call('POST', '/api/signup', { name: 'Ada 2', email: 'ADA@example.test', password: 'correct-horse-1' })
    expect(dup.status).toBe(409)
  })

  it('does not reveal whether an email exists on failed login', async () => {
    const c = client()
    const a = await c.call('POST', '/api/login', { email: 'ada@example.test', password: 'wrong-wrong-1' })
    const b = await c.call('POST', '/api/login', { email: 'nobody@example.test', password: 'wrong-wrong-1' })
    expect(a.status).toBe(401)
    expect(b.status).toBe(401)
    expect(a.json.error).toBe(b.json.error)
  })

  it('logs in, logs out and invalidates the session', async () => {
    const c = client()
    expect((await c.call('POST', '/api/login', { email: 'ada@example.test', password: 'correct-horse-1' })).status).toBe(200)
    const stale = c.cookie
    expect((await c.call('GET', '/api/me')).json.user.name).toBe('Ada')
    await c.call('POST', '/api/logout')
    expect((await c.call('GET', '/api/me')).json.user).toBeNull()
    const replay = await fetch(BASE + '/api/me', { headers: { Cookie: stale } })
    expect((await replay.json()).user).toBeNull()
  })

  it('throttles repeated bad logins', async () => {
    const c = client()
    let last = 0
    for (let i = 0; i < 14; i++) last = (await c.call('POST', '/api/login', { email: 'throttle@example.test', password: 'nope-nope-1' })).status
    expect(last).toBe(429)
  })
})

describe('plans and isolation', () => {
  it('requires login for plan routes', async () => {
    const c = client()
    expect((await c.call('PUT', '/api/plans/abc', plan('abc'))).status).toBe(401)
    expect((await c.call('PUT', '/api/prefs', {})).status).toBe(401)
    expect((await c.call('DELETE', '/api/plans/abc')).status).toBe(401)
  })

  it('stores, returns and validates plans', async () => {
    const c = client()
    await c.call('POST', '/api/signup', { name: 'Plan User', email: 'planuser@example.test', password: 'correct-horse-2' })
    expect((await c.call('PUT', '/api/plans/p1', plan('p1', 'First'))).status).toBe(200)
    expect((await c.call('PUT', '/api/plans/p1', { ...plan('p1', 'First'), name: 'Renamed' })).status).toBe(200)
    const me = await c.call('GET', '/api/me')
    expect(me.json.plans).toHaveLength(1)
    expect(me.json.plans[0].name).toBe('Renamed')
    expect((await c.call('PUT', '/api/plans/p2', { ...plan('p2'), examDate: 'tomorrow' })).status).toBe(400)
    expect((await c.call('PUT', '/api/plans/p2', { ...plan('p2'), weekly: [1, 2, 3] })).status).toBe(400)
    expect((await c.call('PUT', '/api/plans/p2', { ...plan('p2'), weekly: [1, 1, 1, 1, 1, 1, 99] })).status).toBe(400)
    expect((await c.call('PUT', '/api/plans/p2', plan('mismatch'))).status).toBe(400)
    expect((await c.call('PUT', '/api/plans/..%2Fetc', plan('..%2Fetc'))).status).toBe(404)
    expect((await c.call('PUT', '/api/plans/p3', { ...plan('p3'), topics: 'oops' })).status).toBe(400)
  })

  it('keeps one user from reading or changing another user’s plans', async () => {
    const a = client()
    const b = client()
    await a.call('POST', '/api/signup', { name: 'Alice', email: 'alice@example.test', password: 'correct-horse-3' })
    await b.call('POST', '/api/signup', { name: 'Bob', email: 'bob@example.test', password: 'correct-horse-4' })
    await a.call('PUT', '/api/plans/shared-id', plan('shared-id', 'Alice private'))
    expect((await b.call('GET', '/api/me')).json.plans).toHaveLength(0)
    // same id from another account creates a separate record
    await b.call('PUT', '/api/plans/shared-id', plan('shared-id', 'Bob copy'))
    expect((await a.call('GET', '/api/me')).json.plans[0].name).toBe('Alice private')
    expect((await b.call('GET', '/api/me')).json.plans[0].name).toBe('Bob copy')
    await b.call('DELETE', '/api/plans/shared-id')
    expect((await a.call('GET', '/api/me')).json.plans).toHaveLength(1)
    expect((await b.call('GET', '/api/me')).json.plans).toHaveLength(0)
  })

  it('round-trips preferences', async () => {
    const c = client()
    await c.call('POST', '/api/signup', { name: 'Prefs', email: 'prefs@example.test', password: 'correct-horse-5' })
    await c.call('PUT', '/api/prefs', { theme: 'light', widgets: ['week'], sizes: { week: 2 }, activeId: 'x' })
    expect((await c.call('GET', '/api/me')).json.prefs).toEqual({ theme: 'light', widgets: ['week'], sizes: { week: 2 }, activeId: 'x' })
  })
})

describe('account management', () => {
  it('changes password, drops other sessions and rejects the old password', async () => {
    const c1 = client()
    const c2 = client()
    await c1.call('POST', '/api/signup', { name: 'Pw', email: 'pw@example.test', password: 'first-password-1' })
    await c2.call('POST', '/api/login', { email: 'pw@example.test', password: 'first-password-1' })
    expect((await c1.call('POST', '/api/password', { current: 'wrong', next: 'second-password-2' })).status).toBe(401)
    expect((await c1.call('POST', '/api/password', { current: 'first-password-1', next: 'short' })).status).toBe(400)
    expect((await c1.call('POST', '/api/password', { current: 'first-password-1', next: 'second-password-2' })).status).toBe(200)
    expect((await c1.call('GET', '/api/me')).json.user).not.toBeNull()
    expect((await c2.call('GET', '/api/me')).json.user).toBeNull()
    expect((await client().call('POST', '/api/login', { email: 'pw@example.test', password: 'first-password-1' })).status).toBe(401)
    expect((await client().call('POST', '/api/login', { email: 'pw@example.test', password: 'second-password-2' })).status).toBe(200)
  })

  it('deletes the account together with its plans', async () => {
    const c = client()
    await c.call('POST', '/api/signup', { name: 'Gone', email: 'gone@example.test', password: 'delete-me-12345' })
    await c.call('PUT', '/api/plans/gp', plan('gp'))
    expect((await c.call('DELETE', '/api/account', { password: 'nope' })).status).toBe(401)
    expect((await c.call('DELETE', '/api/account', { password: 'delete-me-12345' })).status).toBe(200)
    expect((await c.call('GET', '/api/me')).json.user).toBeNull()
    expect((await client().call('POST', '/api/login', { email: 'gone@example.test', password: 'delete-me-12345' })).status).toBe(401)
    // the email can be registered again, proving the row is really gone
    expect((await client().call('POST', '/api/signup', { name: 'Back', email: 'gone@example.test', password: 'delete-me-12345' })).status).toBe(200)
  })

  it('answers unknown routes with 404 and sends security headers', async () => {
    const c = client()
    const r = await c.call('GET', '/api/nothing')
    expect([401, 404]).toContain(r.status)
    const h = await c.call('GET', '/api/health')
    expect(h.headers.get('x-content-type-options')).toBe('nosniff')
    expect(h.headers.get('x-frame-options')).toBe('DENY')
  })
})

describe('static hosting', () => {
  it('serves the built app and never leaks files outside dist', async () => {
    const { existsSync } = await import('node:fs')
    if (!existsSync('dist/index.html')) return
    const home = await fetch(BASE + '/')
    expect(home.status).toBe(200)
    expect(await home.text()).toMatch(/<div id="root">/)
    const spa = await fetch(BASE + '/some/deep/route')
    expect(spa.status).toBe(200)
    const trav = await fetch(BASE + '/..%2f..%2fpackage.json')
    const body = await trav.text()
    expect(body).not.toMatch(/"name": "cadence"/)
    const trav2 = await fetch(BASE + '/%2e%2e/server/index.mjs')
    expect(await trav2.text()).not.toMatch(/node:sqlite/)
  })
})

describe('malformed input', () => {
  it('answers 400, never 500, to bodies that are not objects', async () => {
    const c = client()
    for (const url of ['/api/signup', '/api/login', '/api/ai/topics', '/api/ai/assist']) {
      for (const raw of ['null', '[]', '"x"', '5', '{oops']) {
        const r = await c.call('POST', url, undefined, raw)
        expect(r.status, `${url} ${raw}`).toBe(400)
      }
    }
  })

  it('rejects bad paths, huge passwords and junk plan contents', async () => {
    expect((await fetch(BASE + '/%E0%A4%A')).status).toBe(400)
    const c = client()
    const long = await c.call('POST', '/api/signup', { name: 'L', email: 'long@example.test', password: 'a'.repeat(500) })
    expect(long.status).toBe(400)
    expect((await c.call('POST', '/api/login', { email: 'long@example.test', password: 'a'.repeat(500) })).status).toBe(401)
    await c.call('POST', '/api/signup', { name: 'M', email: 'malformed@example.test', password: 'correct-horse-9' })
    expect((await c.call('PUT', '/api/prefs', undefined, '[1]')).status).toBe(400)
    const junk = { ...plan('junk1'), topics: [null] }
    expect((await c.call('PUT', '/api/plans/junk1', junk)).status).toBe(400)
    const badSession = { ...plan('junk2'), sessions: [{ id: 's', date: 'tomorrow', minutes: 30 }] }
    expect((await c.call('PUT', '/api/plans/junk2', badSession)).status).toBe(400)
    expect((await c.call('PUT', '/api/plans/ok1', plan('ok1'))).status).toBe(200)
  })
})

describe('ai assist', () => {
  const assist = (c, task, context, headers = {}) =>
    fetch(BASE + '/api/ai/assist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(c.cookie ? { Cookie: c.cookie } : {}), ...headers },
      body: JSON.stringify({ task, context }),
    }).then(async (r) => ({ status: r.status, json: await r.json() }))
  const topics = [{ id: 'a', name: 'A', mastery: 3 }, { id: 'b', name: 'B', mastery: 3 }]
  let c
  beforeAll(async () => {
    c = client()
    await c.call('POST', '/api/signup', { name: 'Assist', email: 'assist@example.test', password: 'correct-horse-9' })
  })

  it('needs a login, a known task and a context', async () => {
    expect((await assist(client(), 'coach', { message: 'x', topics })).status).toBe(401)
    expect((await assist(c, 'bogus', { topics })).status).toBe(400)
    expect((await assist(c, 'coach', null)).status).toBe(400)
  })

  it('coach: keeps only valid topic ids, ratings, days and hours', async () => {
    const r = await assist(c, 'coach', { message: 'I am struggling', today: '2026-09-01', topics })
    expect(r.status).toBe(200)
    expect(r.json.result.mastery).toEqual([{ id: 'a', value: 2 }])
    expect(r.json.result.weekly).toBeNull()
    expect(r.json.result.override).toBeNull()
    expect(r.json.result.reply).toBe('Take it slowly.')
  })

  it('explain: drops topics that were not in the request', async () => {
    const r = await assist(c, 'explain', { headline: 'h', topics: [{ name: 'A', rank: 1 }] })
    expect(r.json.result.summary).toBe('A fine plan.')
    expect(r.json.result.topics).toEqual([{ name: 'A', text: 'Because.' }])
  })

  it('mastery: one rating per topic, only when it differs from the current one', async () => {
    const r = await assist(c, 'mastery', { notes: 'it was hard', topics })
    expect(r.json.result.mastery).toEqual([{ id: 'a', value: 1, reason: 'found it hard' }])
  })

  it('critique: clean levels and no empty items', async () => {
    const r = await assist(c, 'critique', { findings: [], topics: [] })
    expect(r.json.result.items).toEqual([{ level: 'warn', text: 'Revise sooner.' }])
  })

  it('tweaks: snaps to allowed values', async () => {
    const r = await assist(c, 'tweaks', { prefs: { maxSession: 60, bufferPct: 8, mocks: true }, stats: {} })
    // the fake provider tries to turn mocks off with a non-boolean; the student's choice stays
    expect(r.json.result.prefs).toEqual({ maxSession: 45, bufferPct: 30, mocks: true })
    const off = await assist(c, 'tweaks', { prefs: { maxSession: 60, bufferPct: 8, mocks: false }, stats: {} })
    expect(off.json.result.prefs.mocks).toBe(false)
  })

  it('enrich: valid importance range and only known prerequisites', async () => {
    const r = await assist(c, 'enrich', { topic: { name: 'A' }, goal: 'g', others: [{ id: 'b', name: 'B' }] })
    expect(r.json.result.importance).toBeNull()
    expect(r.json.result.prereqs).toEqual(['b'])
    expect(r.json.result.tasks).toEqual(['one', 'two', 'three'])
  })

  it('maps provider failures and repeats come from memory', async () => {
    expect((await assist(c, 'coach', { message: 'denied please', today: '2026-09-01', topics })).status).toBe(424)
    const before = fakeCalls
    await assist(c, 'explain', { headline: 'repeat', topics: [{ name: 'A' }] })
    const again = await assist(c, 'explain', { headline: 'repeat', topics: [{ name: 'A' }] })
    expect(again.json.cached).toBe(true)
    expect(fakeCalls - before).toBe(1)
  })
})

describe('ai topic suggestions', () => {
  const ask = (c, goal, extra = {}, headers = {}) =>
    fetch(BASE + '/api/ai/topics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(c.cookie ? { Cookie: c.cookie } : {}), ...headers },
      body: JSON.stringify({ goal, existing: ['Existing topic'], count: 6, ...extra }),
    }).then(async (r) => ({ status: r.status, json: await r.json() }))

  it('reports the shared provider without revealing the key', async () => {
    const r = await fetch(BASE + '/api/ai/status')
    const j = await r.json()
    expect(j.provider).toBe('openai')
    expect(JSON.stringify(j)).not.toMatch(/test-key/)
    const health = await (await fetch(BASE + '/api/health')).json()
    expect(health.db).toBe(true)
  })

  it('needs a login to use the shared key', async () => {
    const r = await ask(client(), 'cell biology')
    expect(r.status).toBe(401)
  })

  it('returns cleaned topics: no duplicates, clipped sizes, valid importance', async () => {
    const c = client()
    await c.call('POST', '/api/signup', { name: 'Ai', email: 'ai@example.test', password: 'correct-horse-9' })
    const r = await ask(c, 'cell biology and genetics')
    expect(r.status).toBe(200)
    const names = r.json.topics.map((t) => t.name)
    expect(names).not.toContain('Existing topic')
    expect(names).toContain('Cells and membranes')
    expect(names.filter((n) => n === 'Genetics')).toHaveLength(1)
    expect(names).not.toContain('x')
    for (const t of r.json.topics) {
      expect(t.importance).toBeGreaterThanOrEqual(1)
      expect(t.importance).toBeLessThanOrEqual(5)
      expect(t.name.length).toBeLessThanOrEqual(80)
      expect(t.tasks.length).toBeLessThanOrEqual(3)
      for (const task of t.tasks) expect(task.length).toBeLessThanOrEqual(160)
      expect(Array.isArray(t.prereqs)).toBe(true)
    }
  })

  it('answers a repeated request from memory so no second call is paid for', async () => {
    const c = client()
    await c.call('POST', '/api/login', { email: 'ai@example.test', password: 'correct-horse-9' })
    const before = fakeCalls
    const a = await ask(c, 'a goal that is cached')
    const b = await ask(c, 'A  goal that is CACHED')
    expect(a.status).toBe(200)
    expect(b.json.cached).toBe(true)
    expect(fakeCalls - before).toBe(1)
  })

  it('maps provider failures to clear errors', async () => {
    const c = client()
    await c.call('POST', '/api/login', { email: 'ai@example.test', password: 'correct-horse-9' })
    expect((await ask(c, 'denied goal')).status).toBe(424)
    expect((await ask(c, 'ratelimited goal')).status).toBe(429)
    const g = await ask(c, 'garbage goal')
    expect(g.status).toBe(502)
    expect(g.json.error).toMatch(/usable topics/)
  })

  it('validates input', async () => {
    const c = client()
    await c.call('POST', '/api/login', { email: 'ai@example.test', password: 'correct-horse-9' })
    expect((await ask(c, 'x')).status).toBe(400)
    expect((await ask(c, 'y'.repeat(201))).status).toBe(400)
  })

  it('accepts a visitor’s own key without a login and validates it', async () => {
    const ok = await ask(client(), 'bring your own key', {}, { 'X-AI-Key': 'user-key-123456789', 'X-AI-Provider': 'openai' })
    expect(ok.status).toBe(200)
    expect((await ask(client(), 'g1', {}, { 'X-AI-Key': 'user-key-123456789', 'X-AI-Provider': 'nonsense' })).status).toBe(400)
    expect((await ask(client(), 'g2', {}, { 'X-AI-Key': 'has spaces in it 123', 'X-AI-Provider': 'openai' })).status).toBe(400)
    expect((await ask(client(), 'g3', {}, { 'X-AI-Key': 'short', 'X-AI-Provider': 'openai' })).status).toBe(400)
    expect((await ask(client(), 'g4', {}, { 'X-AI-Key': 'user-key-123456789', 'X-AI-Provider': 'openai', 'X-AI-Model': 'bad model!' })).status).toBe(400)
  })

  it('only ever uses Haiku for Claude, whatever model is configured', async () => {
    const port = 3397
    const p2 = spawn('node', ['server/index.mjs'], {
      env: { ...process.env, PORT: String(port), CADENCE_DB: path.join(dir, 'h.db'), CADENCE_NO_ENV_FILE: '1', SIGNUP_LIMIT: '1000', AI_PROVIDER: 'anthropic', AI_API_KEY: 'sk-test-12345678', AI_MODEL: 'claude-opus-expensive' },
      stdio: 'ignore',
    })
    try {
      let status
      for (let i = 0; i < 50; i++) {
        try {
          status = await (await fetch(`http://localhost:${port}/api/ai/status`)).json()
          break
        } catch {
          await new Promise((r) => setTimeout(r, 100))
        }
      }
      expect(status.provider).toBe('anthropic')
      expect(status.model).toMatch(/haiku/i)
    } finally {
      p2.kill()
    }
  })
})
