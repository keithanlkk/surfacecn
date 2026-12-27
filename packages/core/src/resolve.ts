import { clean, normalizeHue } from './color.js'
import {
  surfaces,
  type Mode,
  type OklchColor,
  type ResolveOptions,
  type ResolvedTokens,
  type Surface,
  type SurfaceParams,
  type SurfaceTone,
  type TokenMap,
} from './types.js'

export const weights = [7, 9.5, 11.5] as const
const states = ['hover', 'selected', 'active'] as const

function sameTone(a: SurfaceTone, b: SurfaceTone): boolean {
  return (
    Math.abs(a.lightness - b.lightness) < 1e-6 &&
    Math.abs(a.chroma - b.chroma) < 1e-6 &&
    Math.abs((a.hueOffset ?? 0) - (b.hueOffset ?? 0)) < 1e-4
  )
}

function hueExpr(tone: SurfaceTone): string {
  const offset = tone.hueOffset ?? 0
  if (Math.abs(offset) < 1e-4) return 'var(--surface-hue)'
  const abs = clean(Math.abs(offset), 4)
  return offset > 0 ? `calc(var(--surface-hue) + ${abs})` : `calc(var(--surface-hue) - ${abs})`
}

function paintTone(prefix: string, tone: SurfaceTone): string {
  const lightness = `var(--${prefix}-lightness)`
  const chroma = `calc(var(--${prefix}-chroma) * var(--surface-chroma))`
  const hue = hueExpr(tone)
  return `oklch(${lightness} ${chroma} ${hue})`
}

/**
 * Resolve `SurfaceParams` for one mode into CSS custom properties,
 * separated into engine control `variables`, standard `shadcn` tokens, and `extensions`.
 */
export function resolve(
  _mode: Mode,
  params: SurfaceParams,
  options: ResolveOptions = {},
): ResolvedTokens {
  const { surfaces: layers, textLadder } = params

  const variables: TokenMap = {
    '--surface-hue': String(clean(normalizeHue(params.hue), 4)),
    '--surface-chroma': String(clean(params.chroma / 100, 6)),
    '--ink-strength': String(clean(params.inkStrength, 4)),
    '--field-density': `${clean(params.fieldDensity, 2)}%`,
    '--edge-strength': `${clean(params.edgeStrength, 2)}%`,
  }

  for (const [i, state] of states.entries()) {
    variables[`--ink-${state}-weight`] = `round(nearest, ${weights[i]}% * var(--ink-strength), 0.5%)`
  }

  for (const key of surfaces) {
    variables[`--surface-${key}-lightness`] = `${clean(layers[key].lightness, 4)}%`
    variables[`--surface-${key}-chroma`] = String(clean(layers[key].chroma, 6))
  }

  variables['--text-foreground-lightness'] = `${clean(textLadder.foreground.lightness, 4)}%`
  variables['--text-foreground-chroma'] = String(clean(textLadder.foreground.chroma, 6))
  variables['--text-muted-lightness'] = `${clean(textLadder.muted.lightness, 4)}%`
  variables['--text-muted-chroma'] = String(clean(textLadder.muted.chroma, 6))

  const shadcn: TokenMap = {
    '--background': paintTone('surface-page', layers.page),
    '--foreground': paintTone('text-foreground', textLadder.foreground),
    '--card': paintTone('surface-card', layers.card),
    '--card-foreground': 'var(--foreground)',
    '--popover': paintTone('surface-popover', layers.popover),
    '--popover-foreground': 'var(--foreground)',
    '--muted': paintTone('surface-inset', layers.inset),
    '--muted-foreground': paintTone('text-muted', textLadder.muted),
    '--border': 'color-mix(in oklab, var(--foreground) var(--edge-strength), transparent)',
    '--input': 'color-mix(in oklab, var(--foreground) var(--field-density), transparent)',
    '--sidebar': paintTone('surface-sidebar', layers.sidebar),
    '--sidebar-foreground': 'var(--foreground)',
    '--sidebar-border': 'var(--border)',
  }

  if (options.accentInk) {
    shadcn['--accent'] = 'color-mix(in oklab, var(--foreground) var(--ink-hover-weight), var(--background))'
  }

  const hasGradient = !sameTone(layers.tint, layers.workspace)

  const extensions: TokenMap = {
    '--ink-hover': 'color-mix(in oklab, var(--foreground) var(--ink-hover-weight), transparent)',
    '--ink-selected': 'color-mix(in oklab, var(--foreground) var(--ink-selected-weight), transparent)',
    '--ink-active': 'color-mix(in oklab, var(--foreground) var(--ink-active-weight), transparent)',
    '--modal': paintTone('surface-modal', layers.modal),
    '--paper': paintTone('surface-paper', layers.paper),
    '--background-workspace': paintTone('surface-workspace', layers.workspace),
    '--workspace-tint': paintTone('surface-tint', layers.tint),
    '--workspace-gradient': hasGradient
      ? [
          'radial-gradient(140% 75% at 0% 100%,',
          'var(--workspace-tint) 0%,',
          'color-mix(in oklab, var(--workspace-tint) 90%, transparent) 20%,',
          'color-mix(in oklab, var(--workspace-tint) 65%, transparent) 40%,',
          'color-mix(in oklab, var(--workspace-tint) 35%, transparent) 60%,',
          'color-mix(in oklab, var(--workspace-tint) 10%, transparent) 80%,',
          'transparent 100%)',
        ].join(' ')
      : 'none',
  }

  return {
    variables,
    shadcn,
    extensions,
    all: { ...variables, ...shadcn, ...extensions },
  }
}

export type EvaluatedTokens = {
  surfaces: Record<Surface, OklchColor>
  foreground: OklchColor
  mutedForeground: OklchColor
  border: OklchColor
  input: OklchColor
  ink: Record<(typeof states)[number], OklchColor>
}

function evalTone(tone: SurfaceTone, baseHue: number, chromaScale: number): OklchColor {
  const c = clean(Math.max(0, tone.chroma * chromaScale), 6)
  const h = c === 0 ? 0 : clean(normalizeHue(baseHue + (tone.hueOffset ?? 0)), 4)
  return { l: clean(tone.lightness, 4), c, h, alpha: 1 }
}

/**
 * Compute concrete OKLCH + alpha values for every surface, text, border, input, and ink token.
 * Useful for color parity tests, swatches, and contrast evaluation without a browser DOM.
 */
export function evaluateTokens(params: SurfaceParams): EvaluatedTokens {
  const chromaScale = params.chroma / 100
  const evaluatedSurfaces = {} as Record<Surface, OklchColor>
  for (const key of surfaces) {
    evaluatedSurfaces[key] = evalTone(params.surfaces[key], params.hue, chromaScale)
  }
  const foreground = evalTone(params.textLadder.foreground, params.hue, chromaScale)
  const mutedForeground = evalTone(params.textLadder.muted, params.hue, chromaScale)
  const border: OklchColor = { ...foreground, alpha: clean(params.edgeStrength / 100, 4) }
  const input: OklchColor = { ...foreground, alpha: clean(params.fieldDensity / 100, 4) }
  const ink = {} as Record<(typeof states)[number], OklchColor>
  for (const [i, state] of states.entries()) {
    const weight = Math.round(weights[i]! * params.inkStrength * 2) / 200
    ink[state] = { ...foreground, alpha: clean(weight, 4) }
  }
  return {
    surfaces: evaluatedSurfaces,
    foreground,
    mutedForeground,
    border,
    input,
    ink,
  }
}
