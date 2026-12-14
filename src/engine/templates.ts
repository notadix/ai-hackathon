import { generate, uid } from './scheduler'
import type { Plan, Topic } from './types'

import { CATALOG, type Category, type Seed, type Template } from './catalog'
import type { GoalType } from './types'

export type { Seed, Template, Category }

const generic = (name: string) => [
  `Solve five past-paper style questions on ${name}`,
  `Explain ${name} aloud for five minutes without notes, then check the gaps`,
  `Write a one page summary of ${name} from memory`,
]

export const PROGRAMMING_EXAM = '2026-10-24'

const TEMPLATES: Template[] = [
  {
    id: 'programming',
    name: 'Programming assessment',
    blurb: 'Twelve core topics from variables to trees, for a coding course or assessment.',
    category: 'coding',
    goal: 'exam',
    keywords: ['programming', 'python', 'java', 'c++', 'coding', 'computer science', 'cs', 'software', 'assessment', 'oop'],
    accent: 'var(--learn)',
    weekly: [1.5, 1.5, 1.5, 1.5, 1.5, 3, 3],
    topics: [
      { id: 'vars', name: 'Variables, types and operators', importance: 3, mastery: 3, tasks: ['Predict the output of ten short snippets mixing int, float and string operations', 'Fix five type conversion bugs in a given script', 'Write a unit converter using only variables and operators'] },
      { id: 'control', name: 'Control flow and loops', importance: 4, mastery: 3, prereqs: ['vars'], tasks: ['Trace nested loops by hand and write each variable per iteration', 'Solve FizzBuzz, prime check and pattern printing without notes', 'Convert three for loops to while loops and back'] },
      { id: 'functions', name: 'Functions and scope', importance: 4, mastery: 3, prereqs: ['control'], tasks: ['Refactor a 40 line script into four small functions', 'Predict behaviour of shadowed variables in five examples', 'Write a function with default and keyword arguments and test it'] },
      { id: 'arrays', name: 'Arrays and strings', importance: 4, mastery: 3, prereqs: ['control'], tasks: ['Reverse, rotate and deduplicate an array in place', 'Solve three string problems: palindrome, anagram, longest word', 'Implement two pointer and sliding window once each'] },
      { id: 'recursion', name: 'Recursion', importance: 5, mastery: 2, prereqs: ['functions'], tasks: ['Write factorial, fibonacci and power recursively and draw the call stack', 'Convert a loop based solution to recursion and back', 'Solve subsets and permutations with backtracking'] },
      { id: 'oop', name: 'Object oriented programming', importance: 4, mastery: 3, prereqs: ['functions'], tasks: ['Model a bank account with encapsulation and a subclass', 'Explain inheritance vs composition with one example each', 'Override a method and call the parent version'] },
      { id: 'lists', name: 'Linked lists, stacks and queues', importance: 4, mastery: 2, prereqs: ['arrays', 'oop'], tasks: ['Implement a singly linked list with insert, delete and reverse', 'Build a stack and use it to check balanced brackets', 'Implement a queue with two stacks'] },
      { id: 'trees', name: 'Trees and graphs', importance: 4, mastery: 2, prereqs: ['recursion', 'lists'], tasks: ['Write inorder, preorder and postorder traversals', 'Compute tree height and check if a tree is balanced', 'Run BFS and DFS on a small graph by hand'] },
      { id: 'sorting', name: 'Sorting and searching', importance: 5, mastery: 3, prereqs: ['arrays'], tasks: ['Implement binary search and test edge cases', 'Write insertion sort and merge sort from memory', 'Compare bubble, merge and quick sort on the same input'] },
      { id: 'complexity', name: 'Complexity analysis', importance: 4, mastery: 2, prereqs: ['sorting'], tasks: ['Give the Big-O of ten code snippets and justify each', 'Rank common growth rates and name an algorithm for each', 'Optimise an O(n squared) solution to O(n log n)'] },
      { id: 'exceptions', name: 'Exceptions and file I/O', importance: 2, mastery: 3, tasks: ['Read a file, handle the missing file case and write a summary', 'Create and raise a custom exception', 'Explain try, except, else and finally with an example'] },
      { id: 'debug', name: 'Debugging and testing', importance: 3, mastery: 3, tasks: ['Find five seeded bugs in a short program using prints only', 'Write unit tests for a function including edge cases', 'Use a debugger to step through a failing recursive call'] },
    ],
  },
  {
    id: 'custom',
    name: 'Start from scratch',
    blurb: 'Add your own topics, or let the planner suggest them from a short description.',
    category: 'custom',
    goal: 'exam',
    keywords: [],
    accent: 'var(--fg-2)',
    weekly: [1, 1, 1, 1, 1, 2, 2],
    topics: [],
  },
]

export const ALL_TEMPLATES: Template[] = [...TEMPLATES.slice(0, 1), ...CATALOG, ...TEMPLATES.slice(1)]
export const getTemplate = (id: string) => ALL_TEMPLATES.find((t) => t.id === id) ?? ALL_TEMPLATES[ALL_TEMPLATES.length - 1]

export function topicsFrom(seeds: Seed[], masteries?: Record<string, number>): Topic[] {
  return seeds.map((s) => ({
    id: s.id,
    name: s.name,
    importance: s.importance,
    mastery: masteries?.[s.id] ?? s.mastery,
    prereqs: s.prereqs ?? [],
    credit: 0,
    tasks: s.tasks ?? generic(s.name),
  }))
}

export function blankPlan(p: {
  name: string
  subtitle: string
  templateId: string
  today: string
  examDate: string
  weekly: number[]
  topics: Topic[]
  sample?: boolean
  goal?: GoalType
  goalTarget?: string
  goalNotes?: string
  prefs?: Plan['prefs']
}): Plan {
  const plan: Plan = {
    id: uid(),
    name: p.name,
    subtitle: p.subtitle,
    templateId: p.templateId,
    today: p.today,
    start: p.today,
    examDate: p.examDate,
    weekly: p.weekly,
    overrides: {},
    topics: p.topics,
    sessions: [],
    dirty: false,
    generatedAt: Date.now(),
    sample: p.sample,
    goal: p.goal ? { type: p.goal, target: p.goalTarget, notes: p.goalNotes } : undefined,
    prefs: p.prefs,
  }
  plan.sessions = generate(plan)
  return plan
}

interface Profile {
  key: string
  name: string
  blurb: string
  today: string
  weekly: number[]
  mastery: Record<string, number>
}

export const PROFILES: Profile[] = [
  {
    key: 'aisha',
    name: 'Aisha Rahman',
    blurb: 'Strong overall, 6 hours a week, six weeks left. Weak on recursion and trees.',
    today: '2026-09-14',
    weekly: [1, 0, 1, 0, 1, 1.5, 1.5],
    mastery: { vars: 5, control: 5, functions: 4, arrays: 4, recursion: 2, oop: 4, lists: 3, trees: 2, sorting: 4, complexity: 3, exceptions: 4, debug: 4 },
  },
  {
    key: 'rohan',
    name: 'Rohan Mehta',
    blurb: 'New to most topics, 15 hours a week, six weeks left. Needs a long ramp up and lots of practice.',
    today: '2026-09-14',
    weekly: [1.5, 1.5, 1.5, 1.5, 1.5, 4, 3.5],
    mastery: { vars: 3, control: 2, functions: 2, arrays: 2, recursion: 1, oop: 1, lists: 1, trees: 1, sorting: 2, complexity: 1, exceptions: 1, debug: 2 },
  },
  {
    key: 'meera',
    name: 'Meera Iyer',
    blurb: 'Weekends only, two weeks left. Not everything fits, so the planner triages.',
    today: '2026-10-10',
    weekly: [0, 0, 0, 0, 0, 3, 3],
    mastery: { vars: 4, control: 4, functions: 3, arrays: 3, recursion: 2, oop: 3, lists: 2, trees: 1, sorting: 3, complexity: 2, exceptions: 3, debug: 2 },
  },
]

export function profilePlans(): Plan[] {
  const t = getTemplate('programming')
  return PROFILES.map((p) =>
    blankPlan({
      name: p.name,
      subtitle: 'Programming assessment, 24 Oct 2026',
      templateId: 'programming',
      today: p.today,
      examDate: PROGRAMMING_EXAM,
      weekly: p.weekly,
      topics: topicsFrom(t.topics, p.mastery),
      sample: true,
    }),
  )
}
