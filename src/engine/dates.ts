const DAY = 86_400_000

export const parse = (s: string) => new Date(s + 'T00:00:00Z')
export const iso = (d: Date) => d.toISOString().slice(0, 10)
export const addDays = (s: string, n: number) => iso(new Date(parse(s).getTime() + n * DAY))
/** a minus b, in whole days */
export const diffDays = (a: string, b: string) => Math.round((parse(a).getTime() - parse(b).getTime()) / DAY)
/** Monday = 0 ... Sunday = 6 */
export const dow = (s: string) => (parse(s).getUTCDay() + 6) % 7
let sundayFirst = false
/** show weeks starting on Sunday instead of Monday (weekly hours stay Monday based) */
export const setWeekStartsOnSunday = (v: boolean) => {
  sundayFirst = v
}
export const weekStartsOnSunday = () => sundayFirst
export const weekStart = (s: string) => addDays(s, -((dow(s) + (sundayFirst ? 1 : 0)) % 7))
/** day-of-week column (0 to 6) for the configured first day */
export const dowCol = (s: string) => (dow(s) + (sundayFirst ? 1 : 0)) % 7
export const dowLabels = () => (sundayFirst ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])

export function range(a: string, b: string): string[] {
  const out: string[] = []
  for (let d = a; d <= b; d = addDays(d, 1)) out.push(d)
  return out
}

export function todayISO(): string {
  const n = new Date()
  const m = String(n.getMonth() + 1).padStart(2, '0')
  const d = String(n.getDate()).padStart(2, '0')
  return `${n.getFullYear()}-${m}-${d}`
}

export const DOW_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
export const DOW_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export const dayNum = (s: string) => parse(s).getUTCDate()
export const monthShort = (s: string) => MONTHS[parse(s).getUTCMonth()]
export const fmtShort = (s: string) => `${dayNum(s)} ${monthShort(s)}`
export const fmtDay = (s: string) => `${DOW_SHORT[dow(s)]} ${fmtShort(s)}`
export const fmtLong = (s: string) => `${DOW_LONG[dow(s)]}, ${fmtShort(s)} ${parse(s).getUTCFullYear()}`

export function fmtMin(m: number): string {
  if (m <= 0) return '0m'
  const h = Math.floor(m / 60)
  const r = m % 60
  if (h === 0) return `${r}m`
  return r === 0 ? `${h}h` : `${h}h ${r}m`
}

export function fmtHours(m: number): string {
  const h = m / 60
  return Number.isInteger(h) ? `${h}h` : `${h.toFixed(1)}h`
}
