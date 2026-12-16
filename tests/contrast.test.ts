import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { LOOKS, PALETTES, accentFor, type Look } from '../src/theme.ts'

/** WCAG AA: 4.5:1 for text, 3:1 for large text (the hero's title). */
const AA = 4.5
const AA_LARGE = 3

type RGBA = [number, number, number, number]

function parse(color: string): RGBA {
  const hex = color.match(/^#([0-9a-f]{6})$/i)
  if (hex) {
    const n = parseInt(hex[1], 16)
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1]
  }
  const rgba = color.match(/^rgba?\(([^)]+)\)$/)
  if (rgba) {
    const [r, g, b, a = 1] = rgba[1].split(',').map(Number)
    return [r, g, b, a]
  }
  throw new Error(`Unparsed color ${color}`)
}

/** A color drawn at some opacity over an opaque one, as the browser composites it. */
function over(top: string | RGBA, under: string | RGBA, opacity = 1): RGBA {
  const t = typeof top === 'string' ? parse(top) : top
  const u = typeof under === 'string' ? parse(under) : under
  const a = t[3] * opacity
  return [0, 1, 2].map((i) => t[i] * a + u[i] * (1 - a)).concat(1) as RGBA
}

function luminance([r, g, b]: RGBA) {
  const lin = (c: number) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

function contrast(fg: string | RGBA, bg: string | RGBA) {
  const a = luminance(typeof fg === 'string' ? over(fg, bg) : fg)
  const b = luminance(typeof bg === 'string' ? parse(bg) : bg)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

function expectReadable(fg: string, bg: string | RGBA, what: string, min = AA) {
  const ratio = contrast(fg, bg)
  assert.ok(ratio >= min, `${what}: ${ratio.toFixed(2)}:1, under ${min}:1`)
}

const looks = Object.keys(LOOKS) as Look[]

describe('looks', () => {
  for (const look of looks) {
    const c = LOOKS[look]
    const surfaces = { bg: c.bg, surface: c.surface, 'surface-2': c.surface2, 'surface-3': c.surface3 }

    it(`${look}: text and muted text read on every surface`, () => {
      for (const [name, bg] of Object.entries(surfaces)) {
        expectReadable(c.text, bg, `${look} text on ${name}`)
        expectReadable(c.muted, bg, `${look} muted on ${name}`)
      }
    })

    it(`${look}: status and metric colors read on cards and on their own tint`, () => {
      for (const key of ['good', 'warn', 'danger', 'weight', 'steps', 'run'] as const) {
        expectReadable(c[key], c.surface, `${look} ${key} on surface`)
        expectReadable(c[key], c.surface2, `${look} ${key} on surface-2`)
        expectReadable(c[key], over(c[key], c.surface, 0.14), `${look} ${key} on its chip`)
      }
    })

    it(`${look}: text on a done set's green`, () => {
      expectReadable(c.onGood, c.good, `${look} on-good`)
    })

    it(`${look}: tab bar labels read on the glass`, () => {
      expectReadable(c.muted, over(c.glass, c.bg), `${look} tab label on glass`)
    })
  }
})

describe('palettes', () => {
  for (const palette of PALETTES) {
    for (const look of looks) {
      const c = LOOKS[look]
      const ink = palette.ink[look]
      const { grad, onAccent } = accentFor(palette, look)
      const name = `${palette.name} ${look}`

      it(`${name}: accent text reads on the page and cards`, () => {
        expectReadable(ink, c.bg, `${name} accent on bg`)
        expectReadable(ink, c.surface, `${name} accent on surface`)
        expectReadable(ink, c.surface2, `${name} accent on surface-2`)
        expectReadable(ink, over(grad[0], c.surface, 0.14), `${name} accent on a highlighted card`)
      })

      it(`${name}: the current tab reads in its bubble`, () => {
        expectReadable(ink, over(grad[0], over(c.glass, c.bg), 0.22), `${name} current tab`)
      })

      it(`${name}: button text reads across the gradient`, () => {
        expectReadable(onAccent, grad[0], `${name} button start`)
        expectReadable(onAccent, grad[1], `${name} button end`)
      })

      it(`${name}: white reads on the Up next card`, () => {
        expectReadable('#ffffff', palette.hero[0], `${name} hero start`)
        expectReadable('#ffffff', palette.hero[1], `${name} hero middle`)
        expectReadable('#ffffff', palette.hero[2], `${name} hero end`, AA_LARGE)
      })
    }
  }
})
