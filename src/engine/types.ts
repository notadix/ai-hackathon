export type Kind = 'learn' | 'practice' | 'revise' | 'mock'
/** a session type id: a built in Kind or the id of a custom type */
export type KindId = string

export const KINDS: Kind[] = ['learn', 'practice', 'revise', 'mock']

export const KIND_LABEL: Record<Kind, string> = {
  learn: 'Learn',
  practice: 'Practice',
  revise: 'Revise',
  mock: 'Mock test',
}

/** a session type the student defines. The engine treats it like its base type, for a share of that time. */
export interface CustomKind {
  id: string
  label: string
  color: string
  base: 'learn' | 'practice' | 'revise'
  /** percent of the base type's generated sessions that become this type */
  share: number
}

export type EventType = 'event' | 'milestone' | 'deadline'

export interface CalEvent {
  id: string
  title: string
  date: string
  /** number of days it covers, 1 for a single day */
  days: number
  color: string
  type: EventType
  /** minutes of study time this takes away on each day it covers */
  blocks: number
  note?: string
}

export type GoalType = 'exam' | 'interview' | 'certification' | 'deadline' | 'skill'

export interface Goal {
  type: GoalType
  target?: string
  notes?: string
}

export interface KindStyle {
  label?: string
  /** hex colour chosen in dark mode; light mode uses a darkened version */
  color?: string
}

export interface PlanPrefs {
  /** longest single session in minutes */
  maxSession: number
  /** share of time deliberately left unscheduled */
  bufferPct: number
  /** schedule timed mock tests near the exam */
  mocks: boolean
}

export const DEFAULT_PREFS: PlanPrefs = { maxSession: 60, bufferPct: 8, mocks: true }

export const KIND_DEFAULT_COLOR: Record<Kind, string> = {
  learn: '#7ba8ff',
  practice: '#4fd6a0',
  revise: '#f2b95c',
  mock: '#ff7d8f',
}

export interface Topic {
  id: string
  name: string
  /** 1 (minor) to 5 (heavily examined) */
  importance: number
  /** self rated, 1 (new) to 5 (exam ready) */
  mastery: number
  prereqs: string[]
  /** minutes completed since the last time mastery was rated */
  credit: number
  tasks?: string[]
  color?: string
  notes?: string
}

export interface Session {
  id: string
  date: string
  topicId: string | null
  kind: KindId
  minutes: number
  done: boolean
  locked: boolean
  manual?: boolean
}

export interface Plan {
  id: string
  name: string
  subtitle: string
  templateId: string
  /** the simulated "today" the plan is generated from */
  today: string
  start: string
  examDate: string
  /** hours available, Monday to Sunday */
  weekly: number[]
  /** hours available on a specific date, overrides weekly */
  overrides: Record<string, number>
  topics: Topic[]
  sessions: Session[]
  dirty: boolean
  generatedAt: number
  sample?: boolean
  kinds?: Partial<Record<Kind, KindStyle>>
  customKinds?: CustomKind[]
  events?: CalEvent[]
  goal?: Goal
  prefs?: Partial<PlanPrefs>
}

export interface TopicAnalysis {
  topic: Topic
  rank: number
  weakness: number
  importanceN: number
  prereqBoost: number
  pressureFactor: number
  score: number
  ideal: number
  floor: number
  target: number
  learn: number
  practice: number
  revise: number
  effMastery: number
  deferred: boolean
  deferReason?: string
  /** minutes still scheduled in the future and not done */
  scheduled: number
  projected: number
  share: number
}

export interface Allocation {
  analyses: TopicAnalysis[]
  byId: Record<string, TopicAnalysis>
  pressure: number
  daysLeft: number
  totalMin: number
  mockMin: number
  mockCount: number
  mockLen: number
  bufferMin: number
  allocMin: number
  spareMin: number
  readiness: number
  currentReadiness: number
  status: 'on-track' | 'tight' | 'at-risk' | 'done'
}
