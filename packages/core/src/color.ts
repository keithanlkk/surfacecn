import type { OklchColor } from './types.js'

export type RGB = [number, number, number]

export const clean = (n: number, digits = 6): number => {
  const value = Number(n.toFixed(digits))
  return Object.is(value, -0) ? 0 : value
}

export function normalizeHue(h: number): number {
  const mod = ((h % 360) + 360) % 360
  return Object.is(mod, -0) ? 0 : mod
}

export function wrapHueOffset(delta: number): number {
  let d = normalizeHue(delta)
  if (d > 180) d -= 360
  return clean(d, 4)
}

export function oklchToLinearSrgb(lightness: number, chroma: number, hue: number): RGB {
  const L = lightness / 100
  const rad = (hue * Math.PI) / 180
  const a = chroma * Math.cos(rad)
  const b = chroma * Math.sin(rad)
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
}

export function linearSrgbToOklch([r, g, b]: RGB): { l: number; c: number; h: number } {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  const C = Math.hypot(a, bb)
  const H = C < 1e-6 ? 0 : normalizeHue((Math.atan2(bb, a) * 180) / Math.PI)
  return {
    l: clean(Math.max(0, Math.min(100, L * 100)), 4),
    c: clean(C < 1e-6 ? 0 : C, 6),
    h: clean(H, 4),
  }
}

export function encodeSrgb(channel: number): number {
  const x = Math.min(1, Math.max(0, channel))
  return x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055
}

export function decodeSrgb(channel: number): number {
  const x = Math.min(1, Math.max(0, channel))
  return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
}

export function srgbToLinear([r, g, b]: RGB): RGB {
  return [decodeSrgb(r), decodeSrgb(g), decodeSrgb(b)]
}

export function linearToSrgb([r, g, b]: RGB): RGB {
  return [encodeSrgb(r), encodeSrgb(g), encodeSrgb(b)]
}

/** Alpha-composite `fg` over `bg` in encoded sRGB, returning linear sRGB. */
export function over(fg: RGB, alpha: number, bg: RGB): RGB {
  const mix = (i: 0 | 1 | 2) => {
    const x = encodeSrgb(fg[i]) * alpha + encodeSrgb(bg[i]) * (1 - alpha)
    return decodeSrgb(x)
  }
  return [mix(0), mix(1), mix(2)]
}

export function oklabLightness([r, g, b]: RGB): number {
  return (
    0.2104542553 * Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b) +
    0.793617785 * Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b) -
    0.0040720468 * Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  )
}

export function contrastRatio(a: RGB, b: RGB): number {
  const lum = ([r, g, blue]: RGB) => 0.2126 * r + 0.7152 * g + 0.0722 * blue + 0.05
  const la = lum(a)
  const lb = lum(b)
  return Math.max(la, lb) / Math.min(la, lb)
}

export function inSrgbGamut(rgb: RGB): boolean {
  return rgb.every((x) => x >= -0.0005 && x <= 1.0005)
}

/**
 * Find the alpha percentage (0..100, 0.1% resolution) so `fg` over `bg` in sRGB
 * best matches opaque `target`.
 */
export function solveAlphaPercent(target: OklchColor, fg: OklchColor, bg: OklchColor): number {
  const targetS = linearToSrgb(oklchToLinearSrgb(target.l, target.c, target.h))
  const fgS = linearToSrgb(oklchToLinearSrgb(fg.l, fg.c, fg.h))
  const bgS = linearToSrgb(oklchToLinearSrgb(bg.l, bg.c, bg.h))
  let num = 0
  let den = 0
  for (let i = 0; i < 3; i++) {
    const df = fgS[i]! - bgS[i]!
    num += (targetS[i]! - bgS[i]!) * df
    den += df * df
  }
  if (den < 1e-8) return 10
  const alpha = Math.max(0, Math.min(1, num / den))
  return clean(Math.round(alpha * 1000) / 10, 1)
}

export function circularMeanHue(samples: Array<{ hue: number; weight: number }>): number {
  let x = 0
  let y = 0
  for (const sample of samples) {
    if (sample.weight <= 0) continue
    const rad = (sample.hue * Math.PI) / 180
    x += Math.cos(rad) * sample.weight
    y += Math.sin(rad) * sample.weight
  }
  if (Math.hypot(x, y) < 1e-9) return 0
  return clean(normalizeHue((Math.atan2(y, x) * 180) / Math.PI), 2)
}

function parseAlpha(raw: string | undefined): number {
  if (!raw) return 1
  const trimmed = raw.trim()
  if (trimmed.endsWith('%')) return Math.max(0, Math.min(1, Number.parseFloat(trimmed) / 100))
  return Math.max(0, Math.min(1, Number.parseFloat(trimmed)))
}

function hslToSrgb(h: number, s: number, l: number): RGB {
  const hue = normalizeHue(h) / 360
  const sat = Math.max(0, Math.min(1, s / 100))
  const lig = Math.max(0, Math.min(1, l / 100))
  if (sat === 0) return [lig, lig, lig]
  const q = lig < 0.5 ? lig * (1 + sat) : lig + sat - lig * sat
  const p = 2 * lig - q
  const hue2rgb = (t: number) => {
    let tt = t
    if (tt < 0) tt += 1
    if (tt > 1) tt -= 1
    if (tt < 1 / 6) return p + (q - p) * 6 * tt
    if (tt < 1 / 2) return q
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6
    return p
  }
  return [hue2rgb(hue + 1 / 3), hue2rgb(hue), hue2rgb(hue - 1 / 3)]
}

/**
 * Parse a CSS color literal into OKLCH + alpha.
 * Supports `oklch(...)`, `oklab(...)`, `hsl(...)`, bare shadcn v3 HSL triplets,
 * `rgb(...)`, `#hex`, and `white`/`black`/`transparent`.
 */
export function parseColor(input: string): OklchColor | null {
  const raw = input.trim().toLowerCase()
  if (!raw) return null
  if (raw === 'white') return { l: 100, c: 0, h: 0, alpha: 1 }
  if (raw === 'black') return { l: 0, c: 0, h: 0, alpha: 1 }
  if (raw === 'transparent') return { l: 0, c: 0, h: 0, alpha: 0 }

  // oklch(L C H [/ alpha])
  const oklchMatch = raw.match(
    /^oklch\(\s*([+-]?[\d.]+)(%?)\s+([+-]?[\d.]+)(%?)\s+([+-]?[\d.]+|none)(?:deg)?(?:\s*\/\s*([\d.]+%?))?\s*\)$/,
  )
  if (oklchMatch) {
    const lRaw = Number.parseFloat(oklchMatch[1]!)
    const l = oklchMatch[2] === '%' ? lRaw : lRaw * 100
    const cRaw = Number.parseFloat(oklchMatch[3]!)
    const c = oklchMatch[4] === '%' ? cRaw * 0.004 : cRaw
    const h = oklchMatch[5] === 'none' ? 0 : normalizeHue(Number.parseFloat(oklchMatch[5]!))
    const alpha = parseAlpha(oklchMatch[6])
    return { l: clean(l, 4), c: clean(Math.max(0, c), 6), h: clean(h, 4), alpha: clean(alpha, 4) }
  }

  // oklab(L a b [/ alpha])
  const oklabMatch = raw.match(
    /^oklab\(\s*([+-]?[\d.]+)(%?)\s+([+-]?[\d.]+)\s+([+-]?[\d.]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/,
  )
  if (oklabMatch) {
    const lRaw = Number.parseFloat(oklabMatch[1]!)
    const l = oklabMatch[2] === '%' ? lRaw : lRaw * 100
    const a = Number.parseFloat(oklabMatch[3]!)
    const b = Number.parseFloat(oklabMatch[4]!)
    const c = Math.hypot(a, b)
    const h = c < 1e-6 ? 0 : normalizeHue((Math.atan2(b, a) * 180) / Math.PI)
    const alpha = parseAlpha(oklabMatch[5])
    return { l: clean(l, 4), c: clean(c, 6), h: clean(h, 4), alpha: clean(alpha, 4) }
  }

  // #hex (#rgb, #rgba, #rrggbb, #rrggbbaa)
  const hexMatch = raw.match(/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/)
  if (hexMatch) {
    const hex = hexMatch[1]!
    let r: number
    let g: number
    let b: number
    let alpha = 1
    if (hex.length === 3 || hex.length === 4) {
      r = Number.parseInt(hex[0]! + hex[0]!, 16) / 255
      g = Number.parseInt(hex[1]! + hex[1]!, 16) / 255
      b = Number.parseInt(hex[2]! + hex[2]!, 16) / 255
      if (hex.length === 4) alpha = Number.parseInt(hex[3]! + hex[3]!, 16) / 255
    } else {
      r = Number.parseInt(hex.slice(0, 2), 16) / 255
      g = Number.parseInt(hex.slice(2, 4), 16) / 255
      b = Number.parseInt(hex.slice(4, 6), 16) / 255
      if (hex.length === 8) alpha = Number.parseInt(hex.slice(6, 8), 16) / 255
    }
    const oklch = linearSrgbToOklch(srgbToLinear([r, g, b]))
    return { ...oklch, alpha: clean(alpha, 4) }
  }

  // rgb() / rgba()
  const rgbMatch = raw.match(
    /^rgba?\(\s*([\d.]+%?)[,\s]+([\d.]+%?)[,\s]+([\d.]+%?)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/,
  )
  if (rgbMatch) {
    const parseChannel = (token: string) =>
      token.endsWith('%') ? Number.parseFloat(token) / 100 : Number.parseFloat(token) / 255
    const r = parseChannel(rgbMatch[1]!)
    const g = parseChannel(rgbMatch[2]!)
    const b = parseChannel(rgbMatch[3]!)
    const alpha = parseAlpha(rgbMatch[4])
    const oklch = linearSrgbToOklch(srgbToLinear([r, g, b]))
    return { ...oklch, alpha: clean(alpha, 4) }
  }

  // hsl() / hsla() or bare shadcn v3 triplet "222.2 84% 4.9%"
  const hslMatch = raw.match(
    /^(?:hsla?\(\s*)?([+-]?[\d.]+)(?:deg)?[,\s]+([\d.]+)%[,\s]+([\d.]+)%(?:\s*[,/]\s*([\d.]+%?))?(?:\s*\))?$/,
  )
  if (hslMatch) {
    const h = Number.parseFloat(hslMatch[1]!)
    const s = Number.parseFloat(hslMatch[2]!)
    const l = Number.parseFloat(hslMatch[3]!)
    const alpha = parseAlpha(hslMatch[4])
    const oklch = linearSrgbToOklch(srgbToLinear(hslToSrgb(h, s, l)))
    return { ...oklch, alpha: clean(alpha, 4) }
  }

  return null
}
