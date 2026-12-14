type RGB = [number, number, number]

export const hexToRgb = (h: string): RGB => {
  const m = /^#?([0-9a-f]{6})$/i.exec(h.trim())
  if (!m) return [154, 163, 178]
  const n = parseInt(m[1], 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
const toHex = (c: RGB) => '#' + c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')

export const luminance = ([r, g, b]: RGB) => {
  const f = (v: number) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}
export const contrast = (a: RGB, b: RGB) => {
  const x = luminance(a)
  const y = luminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

const SURFACE: Record<'dark' | 'light', RGB> = { dark: [19, 19, 22], light: [255, 255, 255] }

/**
 * The accent the app may paint with. Whatever the student picks, it is nudged until it stays
 * clearly visible against the page surface, so nothing disappears into the background.
 */
export function tintFor(accent: string, theme: 'dark' | 'light'): { tint: string; onTint: string } {
  let rgb = hexToRgb(accent)
  const surface = SURFACE[theme]
  for (let i = 0; i < 24 && contrast(rgb, surface) < 3.2; i++) rgb = mix(rgb, theme === 'dark' ? [255, 255, 255] : [0, 0, 0], 0.08)
  const dark: RGB = [9, 9, 11]
  const light: RGB = [250, 250, 250]
  return { tint: toHex(rgb), onTint: contrast(rgb, dark) >= contrast(rgb, light) ? '#09090b' : '#fafafa' }
}

export const ACCENTS = ['#7ba8ff', '#4fd6a0', '#f2b95c', '#ff7d8f', '#b69cff', '#5fd3e6', '#ff9b5e', '#c4d96b', '#f08bd2']

/** Background for a heat cell: the stronger the study, the stronger the accent. level is 0 to 1. */
export const heatBg = (level: number) => (level <= 0 ? 'var(--surface-2)' : `color-mix(in oklab, var(--tint) ${Math.round(16 + Math.min(1, level) * 74)}%, var(--surface-2))`)
