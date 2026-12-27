import { describe, expect, it } from 'vitest'
import {
  check,
  defaults,
  fromGaps,
  resolve,
  toCss,
  toGaps,
  toRegistryItem,
  toTailwindTheme,
  type Mode,
  type SurfaceParams,
} from '../src/index.js'

/**
 * Calibrated SurfaceCN ladder modeled after Orbit's approved surface & text spacing
 * (used to verify full 3° hue sweep + 0..100% chroma contrast guarantees).
 */
function calibratedParams(mode: Mode): SurfaceParams {
  if (mode === 'light') {
    return {
      hue: 91,
      chroma: 100,
      inkStrength: 0.5,
      fieldDensity: 10,
      edgeStrength: 10,
      surfaces: {
        modal: { lightness: 100, chroma: 0 },
        popover: { lightness: 100, chroma: 0 },
        card: { lightness: 100, chroma: 0 },
        paper: { lightness: 98.8, chroma: 0.003 },
        page: { lightness: 100, chroma: 0 },
        sidebar: { lightness: 98.8, chroma: 0.003 },
        inset: { lightness: 96.6, chroma: 0.0035 },
        workspace: { lightness: 96.6, chroma: 0.0045 },
        tint: { lightness: 95, chroma: 0.015 },
      },
      textLadder: {
        foreground: { lightness: 15.3, chroma: 0.006 },
        muted: { lightness: 46.6, chroma: 0.025 },
      },
    }
  }
  return {
    hue: 91,
    chroma: 100,
    inkStrength: 1,
    fieldDensity: 13,
    edgeStrength: 11,
    surfaces: {
      modal: { lightness: 26, chroma: 0.003 },
      popover: { lightness: 27, chroma: 0.003 },
      card: { lightness: 24, chroma: 0.003 },
      paper: { lightness: 24, chroma: 0.003 },
      page: { lightness: 22, chroma: 0.003 },
      sidebar: { lightness: 22, chroma: 0.003 },
      inset: { lightness: 19.4, chroma: 0.003 },
      workspace: { lightness: 15.3, chroma: 0.0045 },
      tint: { lightness: 21, chroma: 0.0039 },
    },
    textLadder: {
      foreground: { lightness: 98.8, chroma: 0.003 },
      muted: { lightness: 79.975, chroma: 0.0165 },
    },
  }
}

describe('SurfaceCN core engine', () => {
  it('separates variables, shadcn standard tokens, and extensions with zero --base-* references', () => {
    const resolved = resolve('light', defaults('light'))
    expect(resolved.shadcn['--background']).toBeDefined()
    expect(resolved.shadcn['--foreground']).toBeDefined()
    expect(resolved.shadcn['--muted-foreground']).toBeDefined()
    expect(resolved.shadcn['--sidebar']).toBeDefined()
    expect(resolved.extensions['--ink-hover']).toBeDefined()
    expect(resolved.extensions['--modal']).toBeDefined()
    expect(resolved.extensions['--paper']).toBeDefined()
    expect(resolved.extensions['--background-workspace']).toBeDefined()
    expect(resolved.extensions['--workspace-gradient']).toBe('none')

    for (const value of Object.values(resolved.all)) {
      expect(value).not.toContain('--base-')
    }
  })

  it.each(['light', 'dark'] as const)('round-trips toGaps/fromGaps losslessly in %s mode', (mode) => {
    const layers = structuredClone(defaults(mode).surfaces)
    layers.card.lightness = 26.7
    layers.modal.lightness = 24.2
    layers.tint.lightness = 12.1
    layers.page.chroma = 0.024
    layers.inset.hueOffset = -12.5
    expect(fromGaps(layers.page, toGaps(layers, mode), mode)).toEqual(layers)
  })

  it('passes >= 4.5:1 muted and >= 7:1 primary contrast across every 3° hue and 0%–100% chroma', () => {
    for (const mode of ['light', 'dark'] as const) {
      for (const chroma of [0, 50, 100]) {
        const params = { ...calibratedParams(mode), chroma }
        const results = check(mode, params, { sweepHue: true, hueStep: 3 })
        const errors = results.filter((c) => c.level === 'error')
        expect(errors, `${mode} chroma=${chroma}`).toEqual([])
        const muted = results.find((c) => c.id === 'contrast')!
        const primary = results.find((c) => c.id === 'primary-contrast')!
        expect(muted.value).toBeGreaterThanOrEqual(4.5)
        expect(primary.value).toBeGreaterThanOrEqual(7)
      }
    }
  })

  it('treats layer order as advisory warning (never error) for imported shadcn neutral', () => {
    const darkChecks = check('dark', defaults('dark'))
    const order = darkChecks.find((c) => c.id === 'order')
    expect(order).toEqual({ id: 'order', level: 'warning' })
    expect(darkChecks.find((c) => c.id === 'primary-contrast')?.level).toBe('pass')
    // No spurious workspace/gradient warnings when workspace & tint match page
    expect(darkChecks.map((c) => c.id)).not.toContain('gradient')
    expect(darkChecks.map((c) => c.id)).not.toContain('edge')
  })

  it('flags low contrast, weak hover, weak field, narrow workspace gaps, and out-of-gamut layers', () => {
    const base = calibratedParams('dark')
    expect(check('dark', { ...base, inkStrength: 1.6 })).toContainEqual(
      expect.objectContaining({ id: 'contrast', level: 'error' }),
    )

    const bad = structuredClone(base)
    bad.surfaces.workspace = { lightness: 24, chroma: 0.15 }
    bad.fieldDensity = 2
    bad.inkStrength = 0.1
    const results = check('dark', bad)
    expect(results.map((c) => c.id)).toEqual(
      expect.arrayContaining(['order', 'gradient', 'field', 'hover', 'gamut']),
    )
    expect(results.find((c) => c.id === 'gamut')?.surfaces).toContain('workspace')
  })

  it('exports valid CSS, Tailwind @theme inline, and shadcn registry:theme item', () => {
    const theme = defaults()
    const css = toCss(theme)
    expect(css).toContain(':root {')
    expect(css).toContain('.dark {')
    expect(css).not.toContain('--base-')

    const tw = toTailwindTheme()
    expect(tw).toContain('@theme inline {')
    expect(tw).toContain('--color-ink-hover: var(--ink-hover);')
    expect(tw).toContain('--color-modal: var(--modal);')
    expect(tw).toContain('--color-paper: var(--paper);')
    expect(tw).toContain('--color-background-workspace: var(--background-workspace);')

    const item = toRegistryItem(theme)
    expect(item.$schema).toBe('https://ui.shadcn.com/schema/registry-item.json')
    expect(item.type).toBe('registry:theme')
    expect(item.cssVars.theme['color-ink-hover']).toBe('var(--ink-hover)')
    expect(item.cssVars.light['background']).toBeDefined()
    expect(item.cssVars.dark['background']).toBeDefined()
    // Registry keys must NOT have leading --
    for (const bucket of [item.cssVars.theme, item.cssVars.light, item.cssVars.dark]) {
      for (const key of Object.keys(bucket)) {
        expect(key.startsWith('--'), key).toBe(false)
      }
    }
    expect(item.css?.['@utility surface-ink']).toBeDefined()
  })
})
