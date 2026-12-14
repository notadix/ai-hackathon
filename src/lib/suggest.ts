import { uid } from '../engine/scheduler'
import { ALL_TEMPLATES } from '../engine/templates'
import type { Topic } from '../engine/types'
import { api } from './api'

export interface Suggestion {
  name: string
  importance: number
  prereqs: string[]
  tasks?: string[]
}

export interface SuggestResult {
  topics: Suggestion[]
  source: 'ai' | 'builtin'
  note?: string
}

export interface AiConfig {
  provider: 'gemini' | 'groq' | 'openrouter' | 'anthropic' | 'openai'
  key: string
  model?: string
}

const KEY = 'cadence-ai'
export function getAiConfig(): AiConfig | null {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return raw && raw.key && raw.provider ? raw : null
  } catch {
    return null
  }
}
export function setAiConfig(c: AiConfig | null) {
  try {
    if (c && c.key) localStorage.setItem(KEY, JSON.stringify(c))
    else localStorage.removeItem(KEY)
  } catch {
    /* storage can be blocked */
  }
}

/** extra subjects the templates do not cover, so the built-in suggestions reach further */
const EXTRA: { keywords: string[]; topics: [string, number, string?][] }[] = [
  { keywords: ['python'], topics: [['Syntax, types and control flow', 4], ['Functions and modules', 4, 'Syntax, types and control flow'], ['Lists, dicts, sets and comprehensions', 5, 'Syntax, types and control flow'], ['Files and exceptions', 3, 'Functions and modules'], ['Classes and objects', 4, 'Functions and modules'], ['Standard library and packages', 3], ['Testing and debugging', 3], ['Small projects', 4]] },
  { keywords: ['java', 'c#', 'c++'], topics: [['Syntax and types', 3], ['Classes, objects and inheritance', 5, 'Syntax and types'], ['Interfaces and polymorphism', 4, 'Classes, objects and inheritance'], ['Collections and generics', 4], ['Exceptions and I/O', 3], ['Memory and references', 4], ['Concurrency basics', 3], ['Testing', 3]] },
  { keywords: ['sql', 'database', 'databases', 'dbms'], topics: [['Relational model and keys', 4], ['SELECT, filtering and sorting', 5], ['Joins', 5, 'SELECT, filtering and sorting'], ['Aggregation and grouping', 4, 'SELECT, filtering and sorting'], ['Normalisation', 4, 'Relational model and keys'], ['Transactions and ACID', 4], ['Indexes and query performance', 4, 'Joins'], ['NoSQL basics', 2]] },
  { keywords: ['operating system', 'operating systems', 'os'], topics: [['Processes and threads', 5], ['CPU scheduling', 4, 'Processes and threads'], ['Synchronisation and deadlocks', 5, 'Processes and threads'], ['Memory management and paging', 5], ['File systems', 3], ['I/O and storage', 2]] },
  { keywords: ['network', 'networks', 'networking', 'tcp', 'cn'], topics: [['Layered models', 4], ['IP addressing and routing', 5, 'Layered models'], ['TCP and UDP', 5, 'Layered models'], ['DNS and HTTP', 4, 'TCP and UDP'], ['Switching and Ethernet', 3], ['Network security basics', 3], ['Wireless basics', 2]] },
  { keywords: ['statistics', 'stats'], topics: [['Descriptive statistics', 3], ['Probability distributions', 5], ['Sampling and estimation', 4, 'Probability distributions'], ['Hypothesis testing', 5, 'Sampling and estimation'], ['Regression and correlation', 4, 'Descriptive statistics'], ['Interpreting results', 3]] },
  { keywords: ['linear algebra'], topics: [['Vectors and spaces', 4], ['Matrices and operations', 5], ['Systems of equations', 4, 'Matrices and operations'], ['Determinants', 3, 'Matrices and operations'], ['Eigenvalues and eigenvectors', 5, 'Determinants'], ['Orthogonality and projections', 3, 'Vectors and spaces']] },
  { keywords: ['history'], topics: [['Chronology and key events', 4], ['Causes and consequences', 5], ['Key figures and movements', 4], ['Sources and evidence', 4], ['Essay structure and argument', 5], ['Historiography and debates', 3]] },
  { keywords: ['literature', 'english literature', 'essay'], topics: [['Set texts: plot and themes', 5], ['Characters and relationships', 4], ['Language, form and structure', 5], ['Context and background', 3], ['Quotation bank', 4], ['Essay planning and timed writing', 5]] },
  { keywords: ['law', 'legal'], topics: [['Sources of law', 4], ['Key cases and principles', 5], ['Statutory interpretation', 4], ['Problem questions', 5], ['Essay questions', 4], ['Revision of leading authorities', 3]] },
  { keywords: ['psychology', 'sociology'], topics: [['Core theories and thinkers', 5], ['Research methods', 5], ['Key studies and evidence', 5], ['Applications and debates', 3], ['Statistics for the social sciences', 3], ['Essay technique', 4]] },
  { keywords: ['nursing', 'medical', 'mbbs', 'anatomy', 'pharmacology'], topics: [['Anatomy and physiology systems', 5], ['Pathology', 4], ['Pharmacology', 5], ['Clinical reasoning and cases', 5], ['Practical skills and procedures', 3], ['Ethics and communication', 3], ['Timed question practice', 5]] },
  { keywords: ['accounting', 'finance', 'cfa'], topics: [['Financial statements', 5], ['Double entry and adjustments', 4], ['Ratio analysis', 4, 'Financial statements'], ['Cost and management accounting', 4], ['Time value of money', 4], ['Valuation basics', 3, 'Time value of money'], ['Ethics and standards', 2]] },
  { keywords: ['music', 'theory', 'guitar', 'piano'], topics: [['Notation and rhythm', 4], ['Scales and keys', 5], ['Chords and harmony', 5, 'Scales and keys'], ['Ear training', 4], ['Technique drills', 4], ['Repertoire', 5], ['Sight reading', 3]] },
  { keywords: ['design', 'ux', 'figma', 'art'], topics: [['Principles of layout and hierarchy', 4], ['Colour and typography', 4], ['User research', 4], ['Wireframes and prototypes', 5, 'Principles of layout and hierarchy'], ['Usability testing', 4, 'Wireframes and prototypes'], ['Portfolio pieces', 5]] },
]

EXTRA.push(
  { keywords: ['cybersecurity', 'security', 'infosec', 'ethical hacking', 'cissp'], topics: [['Threats and attack types', 4], ['Cryptography basics', 5], ['Network and web security', 5], ['Identity and access management', 4], ['Secure coding', 4], ['Incident response', 3], ['Risk and compliance', 3]] },
  { keywords: ['devops', 'docker', 'kubernetes', 'ci cd', 'linux'], topics: [['Linux and the shell', 5], ['Version control workflows', 4], ['Containers and images', 5, 'Linux and the shell'], ['Orchestration basics', 4, 'Containers and images'], ['CI and CD pipelines', 4], ['Infrastructure as code', 4], ['Monitoring and logging', 3]] },
  { keywords: ['android', 'ios', 'flutter', 'mobile', 'swift', 'kotlin'], topics: [['Language fundamentals', 4], ['UI building blocks', 5], ['Navigation and state', 4, 'UI building blocks'], ['Networking and storage', 4], ['Device features and permissions', 3], ['Testing and release', 3]] },
  { keywords: ['game', 'unity', 'unreal', 'game development'], topics: [['Game loop and engine basics', 4], ['Input and physics', 4], ['Graphics and animation', 4], ['Game design and level design', 3], ['Audio and polish', 2], ['Small shippable project', 5]] },
  { keywords: ['geography', 'environment', 'climate'], topics: [['Physical processes', 5], ['Human geography and populations', 4], ['Case studies', 5], ['Maps, data and fieldwork skills', 4], ['Environmental issues and policy', 3]] },
  { keywords: ['philosophy', 'ethics', 'logic'], topics: [['Key thinkers and positions', 5], ['Arguments and logic', 5], ['Ethics and applied cases', 4], ['Metaphysics and knowledge', 4], ['Essay and critique technique', 5]] },
  { keywords: ['marketing', 'business studies', 'management', 'entrepreneurship'], topics: [['Marketing mix and strategy', 5], ['Customers and research', 4], ['Finance and operations', 4], ['People and organisations', 3], ['Case study technique', 5]] },
  { keywords: ['compiler', 'compilers', 'automata', 'toc', 'theory of computation'], topics: [['Regular languages and automata', 5], ['Context free grammars', 5, 'Regular languages and automata'], ['Parsing', 4, 'Context free grammars'], ['Turing machines and decidability', 5], ['Code generation and optimisation', 3], ['Complexity classes', 4]] },
)

/** goal specific habits worth adding to almost any plan of that kind */
const BY_TYPE: Record<string, Suggestion[]> = {
  exam: [{ name: 'Past papers and timed practice', importance: 5, prereqs: [] }, { name: 'Summary notes for final review', importance: 3, prereqs: [] }],
  interview: [{ name: 'Behavioural questions', importance: 3, prereqs: [] }, { name: 'Mock interviews out loud', importance: 4, prereqs: [] }],
  certification: [{ name: 'Practice exams and review', importance: 5, prereqs: [] }],
  deadline: [{ name: 'Scope and milestones', importance: 4, prereqs: [] }, { name: 'Review and polish', importance: 3, prereqs: [] }],
  skill: [{ name: 'Projects that apply the skills', importance: 5, prereqs: [] }],
}

const ALIASES: Record<string, string> = {
  js: 'javascript', ts: 'typescript', cs: 'computer science', ds: 'data structures', ml: 'machine learning', dbms: 'database', rdbms: 'database', os: 'operating system',
  cn: 'network', oop: 'programming', dsa: 'data structures algorithms', dp: 'dynamic programming', aws: 'aws', gcp: 'cloud', nlp: 'machine learning', ai: 'machine learning',
  calc: 'calculus', econ: 'economics', bio: 'biology', chem: 'chemistry', phys: 'physics', stats: 'statistics', lit: 'literature', uni: 'university',
}

const GENERIC: Suggestion[] = [
  { name: 'Core concepts and definitions', importance: 5, prereqs: [] },
  { name: 'Key formulas, facts or vocabulary', importance: 4, prereqs: ['Core concepts and definitions'] },
  { name: 'Worked examples', importance: 4, prereqs: ['Core concepts and definitions'] },
  { name: 'Past papers and timed practice', importance: 5, prereqs: ['Worked examples'] },
  { name: 'Common mistakes and weak spots', importance: 3, prereqs: [] },
  { name: 'Summary notes for final review', importance: 3, prereqs: [] },
]

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()
const stem = (w: string) => (w.length > 4 ? w.replace(/(ing|ed|es|s)$/, '') : w)
const words = (s: string) => norm(s).split(' ').filter((w) => w.length > 2)
const stems = (s: string) => norm(s).split(' ').filter(Boolean).map(stem)

const similar = (a: string, b: string) => {
  const x = norm(a)
  const y = norm(b)
  if (!x || !y) return false
  if (x === y || x.includes(y) || y.includes(x)) return true
  const wa = new Set(words(a).map(stem))
  const wb = words(b).map(stem)
  if (!wb.length || !wa.size) return false
  const hit = wb.filter((w) => wa.has(w)).length
  return hit / Math.max(wa.size, wb.length) >= 0.6
}

/** edit distance of at most one, so a single typo still matches */
const nearly = (a: string, b: string) => {
  if (a === b) return true
  if (Math.abs(a.length - b.length) > 1 || a.length < 6) return false
  let i = 0
  let j = 0
  let edits = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++
      j++
    } else {
      if (++edits > 1) return false
      if (a.length > b.length) i++
      else if (b.length > a.length) j++
      else {
        i++
        j++
      }
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1
}

/** Matches the goal to a subject and suggests topics that are not in the plan yet. Works offline. */
export function builtinSuggest(goal: string, existing: string[], count = 10, type?: string): SuggestResult {
  const expanded = norm(goal)
    .split(' ')
    .map((w) => ALIASES[w] ?? w)
    .join(' ')
  const gStems = stems(expanded)
  const gSet = new Set(gStems)
  const phrase = ' ' + gStems.join(' ') + ' '
  // a keyword that many subjects share says little, so it counts for less
  const df = new Map<string, number>()
  for (const kws of [...ALL_TEMPLATES.map((t) => t.keywords), ...EXTRA.map((e) => e.keywords)]) for (const k of new Set(kws.map((x) => stems(x).join(' ')))) df.set(k, (df.get(k) ?? 0) + 1)
  const hit = (kw: string) => {
    const ks = stems(kw)
    if (!ks.length) return 0
    const weight = 1 / Math.sqrt(df.get(ks.join(' ')) ?? 1)
    if (phrase.includes(' ' + ks.join(' ') + ' ')) return (1 + ks.length * 1.2) * weight
    if (ks.length > 1 && ks.every((k) => gSet.has(k))) return (1 + ks.length) * weight
    if (ks.length === 1 && gStems.some((g) => nearly(g, ks[0]))) return 1.5 * weight
    return 0
  }
  type Entry = { score: number; topics: Suggestion[]; name: string }
  const entries: Entry[] = []
  for (const t of ALL_TEMPLATES) {
    if (!t.keywords.length) continue
    let score = t.keywords.reduce((a, k) => a + hit(k), 0)
    score += stems(t.name).filter((w) => w.length > 3 && gSet.has(w)).length * 0.8
    if (score > 0) {
      const byId = new Map(t.topics.map((x) => [x.id, x.name]))
      entries.push({ score, name: t.name, topics: t.topics.map((x) => ({ name: x.name, importance: x.importance, prereqs: (x.prereqs ?? []).map((p) => byId.get(p) ?? '').filter(Boolean), tasks: x.tasks })) })
    }
  }
  for (const e of EXTRA) {
    const score = e.keywords.reduce((a, k) => a + hit(k), 0)
    if (score > 0) entries.push({ score, name: e.keywords[0], topics: e.topics.map(([name, importance, pre]) => ({ name, importance, prereqs: pre ? [pre] : [] })) })
  }
  entries.sort((a, b) => b.score - a.score)

  // take the best subject, and a second one whenever it matches nearly as well or the first runs short
  const seen: string[] = [...existing]
  const out: Suggestion[] = []
  const take = (list: Suggestion[], limit = count) => {
    let added = 0
    for (const x of list) {
      if (out.length >= count || added >= limit) return
      if (seen.some((n) => similar(n, x.name))) continue
      seen.push(x.name)
      out.push({ ...x })
      added++
    }
  }
  const strong = entries.filter((e, i) => i === 0 || e.score >= entries[0].score * 0.55).slice(0, 3)
  // subjects share the list in proportion to how well they match, then any spare room goes to the best match first
  const total = strong.reduce((a, e) => a + e.score, 0) || 1
  for (const e of strong) take(e.topics, Math.max(2, Math.round((count * e.score) / total)))
  for (const e of strong) take(e.topics)
  if (out.length < count) for (const e of entries.slice(strong.length, strong.length + 2)) take(e.topics)
  const matched = out.length > 0
  const reserve = type && BY_TYPE[type] ? BY_TYPE[type] : []
  if (matched && out.length >= count) {
    // keep room for the habits that suit this kind of goal
    const room = reserve.filter((r) => !seen.some((n) => similar(n, r.name))).slice(0, count >= 8 ? 2 : 1)
    if (room.length) out.splice(count - room.length, room.length)
  }
  if (!matched) take(GENERIC)
  take(reserve)
  const names = new Set([...existing, ...out.map((o) => o.name)])
  for (const o of out) o.prereqs = o.prereqs.filter((p) => names.has(p))
  return {
    topics: out.slice(0, count),
    source: 'builtin',
    note: entries.length ? undefined : 'No close match, so these are general study topics. Describe the subject in more detail for better ones.',
  }
}

/** Uses the AI provider when one is configured, and quietly falls back to the built-in suggestions. */
export async function suggestTopics(opts: { goal: string; existing: string[]; count?: number; type?: string }): Promise<SuggestResult> {
  const count = opts.count ?? 10
  const byo = getAiConfig()
  try {
    const r = await api.aiTopics({ goal: opts.goal, existing: opts.existing, count, type: opts.type }, byo)
    if (r.topics.length) return { topics: r.topics, source: 'ai' }
  } catch (err) {
    const status = (err as { status?: number }).status
    const base = builtinSuggest(opts.goal, opts.existing, count, opts.type)
    if (status === 503 || status === 401 || status === 404 || status === undefined) return { ...base, note: base.note ?? (byo ? undefined : 'Built-in suggestions. Add a free AI key in Settings for smarter, more specific ones.') }
    return { ...base, note: `The AI service said: ${(err as Error).message} Showing built-in suggestions instead.` }
  }
  return builtinSuggest(opts.goal, opts.existing, count, opts.type)
}

/** Turns suggestions into topics, linking prerequisites by name. */
export function toTopics(suggestions: Suggestion[], current: Topic[]): Topic[] {
  const nameToId = new Map(current.map((t) => [norm(t.name), t.id]))
  const made = suggestions.map((s) => ({ s, id: uid() }))
  for (const m of made) nameToId.set(norm(m.s.name), m.id)
  return made.map(({ s, id }) => ({
    id,
    name: s.name,
    importance: Math.min(5, Math.max(1, Math.round(s.importance))),
    mastery: 3,
    prereqs: [...new Set(s.prereqs.map((p) => nameToId.get(norm(p))).filter((x): x is string => !!x && x !== id))],
    credit: 0,
    tasks: s.tasks?.length
      ? s.tasks
      : [`Solve five practice questions on ${s.name}`, `Explain ${s.name} aloud for five minutes without notes, then check the gaps`, `Write a one page summary of ${s.name} from memory`],
  }))
}
