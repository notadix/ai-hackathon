import { describe, expect, it } from 'vitest'
import { builtinSuggest, toTopics } from './suggest'

const names = (goal: string, existing: string[] = [], count = 10, type?: string) => builtinSuggest(goal, existing, count, type).topics.map((t) => t.name)
const has = (list: string[], bit: string) => list.some((n) => n.toLowerCase().includes(bit.toLowerCase()))

describe('built-in topic suggestions, by scenario', () => {
  it.each([
    ['Organic chemistry final', 'Organic chemistry'],
    ['AWS solutions architect associate', 'Identity'],
    ['leetcode grind for a google interview', 'Dynamic programming'],
    ['learning spanish for travel', 'Verbs'],
    ['IELTS band 7', 'Writing task 2'],
    ['react developer job prep', 'UI framework'],
    ['SAT in march', 'Algebra'],
    ['quantum mechanics exam', 'Quantum'],
    ['DBMS viva', 'Joins'],
    ['kubernetes and docker basics', 'Containers'],
    ['cybersecurity basics', 'Cryptography'],
    ['GRE verbal and quant', 'Reading comprehension'],
    ['PMP certification', 'Risk management'],
    ['machine learning midterm', 'Regression'],
    ['system design interview', 'Caching'],
    ['calcuus exam', 'Differentiation'],
    ['js frontend', 'JavaScript'],
    ['ml course', 'Neural networks'],
    ['english literature essay paper', 'Quotation'],
    ['nursing licence exam', 'Pharmacology'],
  ])('%s suggests something about %s', (goal, expected) => {
    expect(has(names(goal, [], 12), expected)).toBe(true)
  })

  it('combines two subjects when the goal names both', () => {
    const r = names('CN and OS semester exams', [], 14)
    expect(has(r, 'TCP')).toBe(true)
    expect(has(r, 'Processes and threads')).toBe(true)
  })

  it('never repeats what the plan already has', () => {
    const r = names('SQL and databases', ['Joins', 'Normalisation'], 12)
    expect(has(r, 'Joins')).toBe(false)
    expect(has(r, 'Normalisation')).toBe(false)
    expect(r.length).toBeGreaterThan(3)
  })

  it('falls back to general study topics for nonsense, and says so', () => {
    const r = builtinSuggest('zzzqq xyxyx', [], 6)
    expect(r.topics.length).toBeGreaterThan(3)
    expect(r.note).toMatch(/general/i)
  })

  it('adds habits that suit the kind of goal', () => {
    expect(has(names('python', [], 8, 'interview'), 'Mock interviews')).toBe(true)
    expect(has(names('biology', [], 7, 'exam'), 'Past papers')).toBe(true)
    expect(has(names('web development', [], 12, 'skill'), 'Projects')).toBe(true)
  })

  it('respects the requested count and keeps prerequisites inside the list', () => {
    const r = builtinSuggest('data structures', ['Arrays and strings'], 5)
    expect(r.topics.length).toBeLessThanOrEqual(5)
    const allowed = new Set(['Arrays and strings', ...r.topics.map((t) => t.name)])
    for (const t of r.topics) for (const p of t.prereqs) expect(allowed.has(p)).toBe(true)
  })

  it('turns suggestions into topics with valid ids, importance and prerequisites', () => {
    const r = builtinSuggest('python', [], 8)
    const topics = toTopics(r.topics, [])
    const ids = new Set(topics.map((t) => t.id))
    expect(ids.size).toBe(topics.length)
    for (const t of topics) {
      expect(t.importance).toBeGreaterThanOrEqual(1)
      expect(t.importance).toBeLessThanOrEqual(5)
      for (const p of t.prereqs) expect(ids.has(p)).toBe(true)
      expect(t.tasks?.length).toBeGreaterThan(0)
    }
  })
})
