import {
  contrastRatio,
  inSrgbGamut,
  normalizeHue,
  oklabLightness,
  oklchToLinearSrgb,
  over,
} from './color.js'
import { weights } from './resolve.js'
import {
  surfaces,
  type Check,
  type CheckOptions,
  type Mode,
  type Surface,
  type SurfaceParams,
  type SurfaceTone,
} from './types.js'

function sameTone(a: SurfaceTone, b: SurfaceTone): boolean {
  return (
    Math.abs(a.lightness - b.lightness) < 1e-6 &&
    Math.abs(a.chroma - b.chroma) < 1e-6 &&
    Math.abs((a.hueOffset ?? 0) - (b.hueOffset ?? 0)) < 1e-4
  )
}

/**
 * Evaluate contrast, Ink hover legibility, field visibility, layer order,
 * workspace edge/gradient separation, and sRGB gamut across the hue wheel.
 */
export function check(mode: Mode, params: SurfaceParams, options: CheckOptions = {}): Check[] {
  const { surfaces: tones, textLadder } = params
  const scale = params.chroma / 100
  const dark = mode === 'dark'
  const sweepHue = options.sweepHue ?? true
  const hueStep = Math.max(1, options.hueStep ?? 3)

  const hues: number[] = []
  if (sweepHue) {
    for (let h = 0; h < 360; h += hueStep) hues.push(h)
  } else {
    hues.push(normalizeHue(params.hue))
  }

  let mutedContrast = Infinity
  let primaryContrast = Infinity
  let hoverDelta = Infinity
  let fieldContrast = Infinity
  const gamut = new Set<Surface>()

  for (const h of hues) {
    const fgHue = normalizeHue(h + (textLadder.foreground.hueOffset ?? 0))
    const mutedHue = normalizeHue(h + (textLadder.muted.hueOffset ?? 0))
    const fg = oklchToLinearSrgb(
      textLadder.foreground.lightness,
      textLadder.foreground.chroma * scale,
      fgHue,
    )
    const mutedText = oklchToLinearSrgb(
      textLadder.muted.lightness,
      textLadder.muted.chroma * scale,
      mutedHue,
    )

    for (const key of surfaces) {
      const tone = tones[key]
      const surfaceHue = normalizeHue(h + (tone.hueOffset ?? 0))
      const raw = oklchToLinearSrgb(tone.lightness, tone.chroma * scale, surfaceHue)
      if (!inSrgbGamut(raw)) gamut.add(key)
      const bg = over(fg, 0, raw)
      const inputBg = over(fg, params.fieldDensity / 200, bg)

      mutedContrast = Math.min(mutedContrast, contrastRatio(mutedText, bg), contrastRatio(mutedText, inputBg))
      primaryContrast = Math.min(primaryContrast, contrastRatio(fg, bg), contrastRatio(fg, inputBg))
      fieldContrast = Math.min(fieldContrast, contrastRatio(inputBg, bg))

      for (const weight of weights) {
        const alpha = Math.round(weight * params.inkStrength * 2) / 200
        const painted = over(fg, alpha, bg)
        mutedContrast = Math.min(mutedContrast, contrastRatio(mutedText, painted))
        primaryContrast = Math.min(primaryContrast, contrastRatio(fg, painted))
        if (weight === weights[0]) {
          hoverDelta = Math.min(hoverDelta, Math.abs(oklabLightness(painted) - oklabLightness(bg)))
        }
      }
    }
  }

  const checks: Check[] = [
    { id: 'contrast', value: mutedContrast, level: mutedContrast < 4.5 ? 'error' : 'pass' },
    {
      id: 'primary-contrast',
      value: primaryContrast,
      level: primaryContrast < 7 ? 'error' : 'pass',
    },
    {
      id: 'hover',
      value: hoverDelta,
      level: hoverDelta < 0.015 ? 'error' : hoverDelta < 0.025 ? 'warning' : 'pass',
    },
  ]

  if (fieldContrast < 1.05) {
    checks.push({ id: 'field', level: 'warning', value: fieldContrast })
  }

  // Layer order is advisory (warning, never error) so imported shadcn themes
  // where Dark --muted is lighter than --background or --card === --popover don't fail.
  const { workspace, inset, page, card, popover, tint } = tones
  const hasWorkspace = !sameTone(workspace, page)
  const hasGradient = !sameTone(tint, workspace)

  if (dark) {
    const order = hasWorkspace ? [workspace, inset, page, card, popover] : [inset, page, card, popover]
    if (order.some((t, i) => i > 0 && t.lightness <= order[i - 1]!.lightness)) {
      checks.push({ id: 'order', level: 'warning' })
    }
    if (hasGradient && tint.lightness - workspace.lightness < 2.5) {
      checks.push({ id: 'gradient', level: 'warning' })
    }
    if (hasGradient && page.lightness - tint.lightness < 1) {
      checks.push({ id: 'edge', level: 'warning' })
    }
  } else {
    if (inset.lightness > page.lightness) {
      checks.push({ id: 'order', level: 'warning' })
    }
    if (hasWorkspace && page.lightness - workspace.lightness < 2.8) {
      checks.push({ id: 'edge', level: 'warning' })
    }
    if (hasGradient && workspace.lightness - tint.lightness + 1e-10 < 1.6) {
      checks.push({ id: 'gradient', level: 'warning' })
    }
  }

  if (gamut.size > 0) {
    checks.push({ id: 'gamut', level: 'warning', surfaces: [...gamut] })
  }

  return checks
}
