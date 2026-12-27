import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  SHADCN_NEUTRAL_CSS,
  defaults,
  evaluateTokens,
  fromCss,
  linearToSrgb,
  oklchToLinearSrgb,
  over,
  parseColor,
  resolve,
  toCss,
  type Mode,
  type OklchColor,
} from '../src/index.js'

type BaseColorFixture = Record<string, Record<Mode, Record<string, string>>>

const fixture: BaseColorFixture = JSON.parse(
  readFileSync(new URL('./fixtures/shadcn-base-colors.json', import.meta.url), 'utf8'),
)

function toCssFromFixture(entry: Record<Mode, Record<string, string>>): string {
  const block = (selector: string, map: Record<string, string>) =>
    `${selector} {\n${Object.entries(map)
      .map(([k, v]) => `  --${k}: ${v};`)
      .join('\n')}\n}`
  return `${block(':root', entry.light)}\n\n${block('.dark', entry.dark)}`
}

function expectSameOklch(actual: OklchColor, expected: OklchColor, label: string) {
  expect(actual.l, `${label} lightness`).toBeCloseTo(expected.l, 3)
  expect(actual.c, `${label} chroma`).toBeCloseTo(expected.c, 4)
  if (expected.c > 1e-4) {
    const diff = Math.abs((((actual.h - expected.h + 540) % 360) - 180))
    expect(diff, `${label} hue`).toBeLessThan(0.02)
  }
  expect(actual.alpha, `${label} alpha`).toBeCloseTo(expected.alpha, 3)
}

function srgbMaxChannelDiff255(a: OklchColor, b: OklchColor, bg: OklchColor): number {
  const bgLin = oklchToLinearSrgb(bg.l, bg.c, bg.h)
  const aLin = a.alpha < 1 ? over(oklchToLinearSrgb(a.l, a.c, a.h), a.alpha, bgLin) : oklchToLinearSrgb(a.l, a.c, a.h)
  const bLin = b.alpha < 1 ? over(oklchToLinearSrgb(b.l, b.c, b.h), b.alpha, bgLin) : oklchToLinearSrgb(b.l, b.c, b.h)
  const aSrgb = linearToSrgb(aLin)
  const bSrgb = linearToSrgb(bLin)
  return Math.max(
    Math.abs(aSrgb[0] - bSrgb[0]) * 255,
    Math.abs(aSrgb[1] - bSrgb[1]) * 255,
    Math.abs(aSrgb[2] - bSrgb[2]) * 255,
  )
}

describe('shadcn v4 base color parity', () => {
  it('defaults() equals importing shadcn neutral', () => {
    expect(defaults()).toEqual(fromCss(SHADCN_NEUTRAL_CSS))
    expect(defaults('light')).toEqual(fromCss(SHADCN_NEUTRAL_CSS).light)
    expect(defaults('dark')).toEqual(fromCss(SHADCN_NEUTRAL_CSS).dark)
  })

  describe.each(Object.entries(fixture))('%s', (name, colors) => {
    const css = toCssFromFixture(colors)
    const imported = fromCss(css)

    it.each(['light', 'dark'] as const)('%s mode matches all surface and text tokens exactly', (mode) => {
      const evaluated = evaluateTokens(imported[mode])
      const expected = (token: string) => {
        const parsed = parseColor(colors[mode][token]!)
        if (!parsed) throw new Error(`Could not parse ${name}.${mode}.${token}`)
        return parsed
      }

      // Exact OKLCH parity on every opaque surface and text token
      expectSameOklch(evaluated.surfaces.page, expected('background'), `${name}.${mode}.background`)
      expectSameOklch(evaluated.surfaces.card, expected('card'), `${name}.${mode}.card`)
      expectSameOklch(evaluated.surfaces.popover, expected('popover'), `${name}.${mode}.popover`)
      expectSameOklch(evaluated.surfaces.inset, expected('muted'), `${name}.${mode}.muted`)
      expectSameOklch(evaluated.surfaces.sidebar, expected('sidebar'), `${name}.${mode}.sidebar`)
      expectSameOklch(evaluated.foreground, expected('foreground'), `${name}.${mode}.foreground`)
      expectSameOklch(evaluated.mutedForeground, expected('muted-foreground'), `${name}.${mode}.muted-foreground`)

      // Safe defaults for extension surfaces before any edits
      expectSameOklch(evaluated.surfaces.modal, evaluated.surfaces.popover, `${name}.${mode}.modal`)
      expectSameOklch(evaluated.surfaces.paper, evaluated.surfaces.card, `${name}.${mode}.paper`)
      expectSameOklch(evaluated.surfaces.workspace, evaluated.surfaces.page, `${name}.${mode}.workspace`)
      expectSameOklch(evaluated.surfaces.tint, evaluated.surfaces.workspace, `${name}.${mode}.tint`)

      // Border & input alpha parity
      const expectedBorder = expected('border')
      const expectedInput = expected('input')
      if (mode === 'dark') {
        expect(evaluated.border.alpha).toBeCloseTo(expectedBorder.alpha, 3)
        expect(evaluated.input.alpha).toBeCloseTo(expectedInput.alpha, 3)
      }
      // Composited over page background, border and input match closely (0.00 diff on neutral light, ~0.5/255 on neutral dark)
      const borderDiff = srgbMaxChannelDiff255(evaluated.border, expectedBorder, evaluated.surfaces.page)
      const inputDiff = srgbMaxChannelDiff255(evaluated.input, expectedInput, evaluated.surfaces.page)
      const maxAllowed = name === 'neutral' ? 0.8 : 7
      expect(borderDiff, `${name}.${mode}.border sRGB diff`).toBeLessThanOrEqual(maxAllowed)
      expect(inputDiff, `${name}.${mode}.input sRGB diff`).toBeLessThanOrEqual(maxAllowed)
    })

    it('round-trips SurfaceCN toCss() output losslessly', () => {
      const exported = toCss(imported)
      const reimported = fromCss(exported)
      expect(reimported).toEqual(imported)
    })
  })

  it('imports shadcn v3 bare HSL triplets, hex, and rgb tokens cleanly', () => {
    const legacyCss = `
      :root {
        --background: 0 0% 100%;
        --foreground: 222.2 84% 4.9%;
        --card: #ffffff;
        --popover: rgb(255, 255, 255);
        --muted: 210 40% 96.1%;
        --muted-foreground: 215.4 16.3% 46.9%;
        --border: 214.3 31.8% 91.4%;
        --input: 214.3 31.8% 91.4%;
      }
      .dark {
        --background: 222.2 84% 4.9%;
        --foreground: 210 40% 98%;
        --card: #090e1a;
        --popover: #090e1a;
        --muted: 217.2 32.6% 17.5%;
        --muted-foreground: 215 20.2% 65.1%;
        --border: 217.2 32.6% 17.5%;
        --input: 217.2 32.6% 17.5%;
      }
    `
    const parsed = fromCss(legacyCss)
    expect(parsed.light.surfaces.page.lightness).toBeCloseTo(100, 2)
    expect(parsed.light.surfaces.inset.lightness).toBeGreaterThan(95)
    expect(parsed.dark.surfaces.page.lightness).toBeLessThan(20)
    expect(parsed.dark.textLadder.foreground.lightness).toBeGreaterThan(95)
  })

  it('never touches excluded shadcn tokens by default', () => {
    const resolved = resolve('light', defaults('light'))
    for (const untouched of [
      '--primary',
      '--primary-foreground',
      '--secondary',
      '--secondary-foreground',
      '--accent',
      '--accent-foreground',
      '--destructive',
      '--ring',
      '--radius',
      '--chart-1',
    ]) {
      expect(resolved.all[untouched], untouched).toBeUndefined()
    }
  })

  it('emits opaque Ink --accent only when accentInk option is enabled', () => {
    const resolved = resolve('dark', defaults('dark'), { accentInk: true })
    expect(resolved.shadcn['--accent']).toBe(
      'color-mix(in oklab, var(--foreground) var(--ink-hover-weight), var(--background))',
    )
  })
})
