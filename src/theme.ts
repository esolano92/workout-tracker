import { useCallback, useEffect, useSyncExternalStore } from 'react'

/**
 * The app's looks (light or dark neutrals) and color palettes (the accent), applied as CSS custom
 * properties on <html>. Kept on the device, not in backups: each phone can have its own.
 * tests/contrast.test.ts checks every palette in both looks for readable text.
 */

export const THEME_KEY = 'workout-tracker:theme'

export type Appearance = 'dark' | 'light' | 'system'
export type Look = 'dark' | 'light'
export type PaletteId = 'ember' | 'ocean' | 'forest' | 'grape' | 'gold' | 'mono'

export interface LookColors {
  bg: string
  surface: string
  surface2: string
  surface3: string
  text: string
  muted: string
  placeholder: string
  line: string
  lineStrong: string
  /** The tab bar's and pinned header's frosted glass. */
  glass: string
  sheen: string
  shadow: string
  good: string
  onGood: string
  warn: string
  danger: string
  weight: string
  steps: string
  run: string
  /** How strongly the accent tints the page background. */
  glow: string
}

export const LOOKS: Record<Look, LookColors> = {
  dark: {
    bg: '#08090c',
    surface: '#121318',
    surface2: '#1a1c23',
    surface3: '#23262f',
    text: '#f4f5f8',
    muted: '#9aa0ad',
    placeholder: '#6b7180',
    line: 'rgba(255, 255, 255, 0.07)',
    lineStrong: 'rgba(255, 255, 255, 0.12)',
    glass: 'rgba(22, 23, 29, 0.72)',
    sheen: 'rgba(255, 255, 255, 0.025)',
    shadow: '0 10px 30px rgba(0, 0, 0, 0.35)',
    good: '#34d399',
    onGood: '#04251a',
    warn: '#fbbf24',
    danger: '#ff6b78',
    weight: '#a78bfa',
    steps: '#2dd4bf',
    run: '#38bdf8',
    glow: '13%',
  },
  light: {
    bg: '#f3f4f7',
    surface: '#ffffff',
    surface2: '#f3f4f8',
    surface3: '#e6e8ee',
    text: '#12141b',
    muted: '#596070',
    placeholder: '#8c92a0',
    line: 'rgba(17, 20, 30, 0.08)',
    lineStrong: 'rgba(17, 20, 30, 0.15)',
    glass: 'rgba(255, 255, 255, 0.72)',
    sheen: 'rgba(255, 255, 255, 0)',
    shadow: '0 10px 30px rgba(20, 24, 40, 0.10)',
    good: '#046c4e',
    onGood: '#ffffff',
    warn: '#9a4508',
    danger: '#c81e3a',
    weight: '#6d28d9',
    steps: '#0d6b63',
    run: '#0369a1',
    glow: '9%',
  },
}

interface AccentColors {
  /** The gradient on filled buttons and selected chips. */
  grad: [string, string]
  /** Text on that gradient. */
  onAccent: string
}

export interface Palette extends AccentColors {
  id: PaletteId
  name: string
  /** The "Up next" card. White text sits on it, so it stays deep in both looks. */
  hero: [string, string, string]
  /** Accent-colored text and icons: eyebrows, links, the current tab. */
  ink: Record<Look, string>
  /** Gradient overrides for the light look. */
  light?: Partial<AccentColors>
}

export const PALETTES: Palette[] = [
  {
    id: 'ember',
    name: 'Ember',
    grad: ['#ff8a3d', '#ff3d6e'],
    onAccent: '#1c0a05',
    hero: ['#c2410c', '#be123c', '#6d28d9'],
    ink: { dark: '#ff8a4c', light: '#b13a0a' },
  },
  {
    id: 'ocean',
    name: 'Ocean',
    grad: ['#38bdf8', '#818cf8'],
    onAccent: '#06121f',
    hero: ['#0369a1', '#4338ca', '#1e1b4b'],
    ink: { dark: '#38bdf8', light: '#0369a1' },
  },
  {
    id: 'forest',
    name: 'Forest',
    grad: ['#a3e635', '#34d399'],
    onAccent: '#0a1f0e',
    hero: ['#3f6212', '#047857', '#064e3b'],
    ink: { dark: '#a3e635', light: '#3f6212' },
  },
  {
    id: 'grape',
    name: 'Grape',
    grad: ['#d8b4fe', '#f472b6'],
    onAccent: '#1e0a24',
    hero: ['#7e22ce', '#be185d', '#4c1d95'],
    ink: { dark: '#c99afc', light: '#7e22ce' },
  },
  {
    id: 'gold',
    name: 'Gold',
    grad: ['#fcd34d', '#fb923c'],
    onAccent: '#1f1302',
    hero: ['#b45309', '#c2410c', '#7c2d12'],
    ink: { dark: '#fbbf24', light: '#b45309' },
  },
  {
    id: 'mono',
    name: 'Mono',
    grad: ['#f4f5f8', '#b8bcc6'],
    onAccent: '#0b0c10',
    hero: ['#1f2937', '#374151', '#111827'],
    ink: { dark: '#e5e7eb', light: '#1f2937' },
    light: { grad: ['#1f2330', '#454b5c'], onAccent: '#ffffff' },
  },
]

export const paletteOf = (id: string): Palette => PALETTES.find((p) => p.id === id) ?? PALETTES[0]

export function accentFor(palette: Palette, look: Look): AccentColors {
  return look === 'light' ? { ...palette, ...palette.light } : palette
}

export interface ThemeChoice {
  appearance: Appearance
  palette: PaletteId
}

const DEFAULT: ThemeChoice = { appearance: 'dark', palette: 'ember' }
const PREFERS_DARK = '(prefers-color-scheme: dark)'

function storage(): Storage | undefined {
  try {
    return globalThis.localStorage
  } catch {
    return undefined
  }
}

let cached: { raw: string | null | undefined; choice: ThemeChoice } | undefined

export function storedTheme(): ThemeChoice {
  let raw: string | null | undefined
  try {
    raw = storage()?.getItem(THEME_KEY)
  } catch {
    raw = null
  }
  if (cached && cached.raw === raw) return cached.choice
  let choice = DEFAULT
  try {
    const parsed = raw ? (JSON.parse(raw) as Partial<ThemeChoice>) : {}
    choice = {
      appearance: parsed.appearance === 'light' || parsed.appearance === 'system' ? parsed.appearance : 'dark',
      palette: paletteOf(parsed.palette ?? DEFAULT.palette).id,
    }
  } catch {
    // Unreadable choice: the default look.
  }
  cached = { raw, choice }
  return choice
}

export const lookOf = (appearance: Appearance): Look =>
  appearance === 'system' ? (globalThis.matchMedia?.(PREFERS_DARK).matches ? 'dark' : 'light') : appearance

const kebab = (s: string) => s.replace(/[A-Z0-9]/g, (c) => `-${c.toLowerCase()}`)

/** Draws the page in a theme. Called before the first render too, so the app opens in it. */
export function applyTheme(choice: ThemeChoice = storedTheme()) {
  const root = globalThis.document?.documentElement
  if (!root) return
  const look = lookOf(choice.appearance)
  const palette = paletteOf(choice.palette)
  const accent = accentFor(palette, look)
  const vars: Record<string, string> = {
    ...Object.fromEntries(Object.entries(LOOKS[look]).map(([k, v]) => [`--${kebab(k)}`, v])),
    '--accent': palette.ink[look],
    '--accent-1': accent.grad[0],
    '--accent-2': accent.grad[1],
    '--on-accent': accent.onAccent,
    '--hero-1': palette.hero[0],
    '--hero-2': palette.hero[1],
    '--hero-3': palette.hero[2],
  }
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value)
  root.dataset.theme = look
  root.dataset.palette = palette.id
  root.style.colorScheme = look
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', LOOKS[look].bg)
}

const listeners = new Set<() => void>()

export function chooseTheme(patch: Partial<ThemeChoice>) {
  const next = { ...storedTheme(), ...patch }
  try {
    storage()?.setItem(THEME_KEY, JSON.stringify(next))
  } catch {
    // Not kept on this device; still applied for this visit.
  }
  applyTheme(next)
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  const onStorage = (e: StorageEvent) => {
    if (e.key === THEME_KEY || e.key === null) listener()
  }
  globalThis.addEventListener?.('storage', onStorage)
  return () => {
    listeners.delete(listener)
    globalThis.removeEventListener?.('storage', onStorage)
  }
}

/** The theme chosen and a way to change it. Follows the device while the choice is "system". */
export function useTheme(): [ThemeChoice, (patch: Partial<ThemeChoice>) => void] {
  const choice = useSyncExternalStore(subscribe, storedTheme)

  useEffect(() => {
    applyTheme(choice)
    if (choice.appearance !== 'system') return
    const media = globalThis.matchMedia?.(PREFERS_DARK)
    const follow = () => applyTheme(choice)
    media?.addEventListener('change', follow)
    return () => media?.removeEventListener('change', follow)
  }, [choice])

  return [choice, useCallback((patch: Partial<ThemeChoice>) => chooseTheme(patch), [])]
}
