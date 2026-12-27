import {
  circularMeanHue,
  clean,
  parseColor,
  solveAlphaPercent,
  wrapHueOffset,
} from './color.js'
import {
  surfaces,
  type Mode,
  type OklchColor,
  type Surface,
  type SurfaceParams,
  type SurfaceTone,
  type ThemeParams,
  type TokenMap,
  type Tones,
} from './types.js'

const SHADCN_NEUTRAL_TOKENS: Record<Mode, TokenMap> = {
  light: {
    '--background': 'oklch(1 0 0)',
    '--foreground': 'oklch(0.145 0 0)',
    '--card': 'oklch(1 0 0)',
    '--card-foreground': 'oklch(0.145 0 0)',
    '--popover': 'oklch(1 0 0)',
    '--popover-foreground': 'oklch(0.145 0 0)',
    '--muted': 'oklch(0.97 0 0)',
    '--muted-foreground': 'oklch(0.556 0 0)',
    '--border': 'oklch(0.922 0 0)',
    '--input': 'oklch(0.922 0 0)',
    '--sidebar': 'oklch(0.985 0 0)',
    '--sidebar-foreground': 'oklch(0.145 0 0)',
    '--sidebar-border': 'oklch(0.922 0 0)',
  },
  dark: {
    '--background': 'oklch(0.145 0 0)',
    '--foreground': 'oklch(0.985 0 0)',
    '--card': 'oklch(0.205 0 0)',
    '--card-foreground': 'oklch(0.985 0 0)',
    '--popover': 'oklch(0.205 0 0)',
    '--popover-foreground': 'oklch(0.985 0 0)',
    '--muted': 'oklch(0.269 0 0)',
    '--muted-foreground': 'oklch(0.708 0 0)',
    '--border': 'oklch(1 0 0 / 10%)',
    '--input': 'oklch(1 0 0 / 15%)',
    '--sidebar': 'oklch(0.205 0 0)',
    '--sidebar-foreground': 'oklch(0.985 0 0)',
    '--sidebar-border': 'oklch(1 0 0 / 10%)',
  },
}

export const SHADCN_NEUTRAL_CSS = `:root {
${Object.entries(SHADCN_NEUTRAL_TOKENS.light)
  .map(([k, v]) => `  ${k}: ${v};`)
  .join('\n')}
}

.dark {
${Object.entries(SHADCN_NEUTRAL_TOKENS.dark)
  .map(([k, v]) => `  ${k}: ${v};`)
  .join('\n')}
}
`

function normalizeTokenKey(key: string): string {
  return key.startsWith('--') ? key : `--${key}`
}

function normalizeTokenMap(map: TokenMap | undefined): TokenMap {
  if (!map) return {}
  const out: TokenMap = {}
  for (const [k, v] of Object.entries(map)) {
    out[normalizeTokenKey(k.trim())] = v.trim()
  }
  return out
}

function isDarkSelector(selector: string): boolean {
  return /\.dark\b|\[data-theme\s*=\s*["']?dark["']?\]/i.test(selector)
}

function isLightSelector(selector: string): boolean {
  if (isDarkSelector(selector)) return false
  return /:root\b|:host\b|\bhtml\b|\[data-theme\s*=\s*["']?light["']?\]/i.test(selector)
}

function parseDeclarations(body: string, target: TokenMap): void {
  const re = /(--[\w-]+)\s*:\s*([^;]+);?/g
  let match: RegExpExecArray | null
  while ((match = re.exec(body)) !== null) {
    target[match[1]!.trim()] = match[2]!.trim()
  }
}

/**
 * Extract `:root` (light) and `.dark` / `[data-theme="dark"]` (dark) custom property maps from CSS.
 */
export function parseCssBlocks(css: string): Record<Mode, TokenMap> {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const result: Record<Mode, TokenMap> = { light: {}, dark: {} }

  // Walk braces to handle top-level blocks and @layer / @media wrappers cleanly.
  const stack: Array<{ selector: string; start: number; isAtRule: boolean }> = []
  let segmentStart = 0

  for (let i = 0; i < stripped.length; i++) {
    const ch = stripped[i]
    if (ch === '{') {
      const header = stripped.slice(segmentStart, i).trim()
      const isAtRule = header.startsWith('@')
      stack.push({ selector: header, start: i + 1, isAtRule })
      segmentStart = i + 1
    } else if (ch === '}') {
      const top = stack.pop()
      if (top && !top.isAtRule) {
        const body = stripped.slice(top.start, i)
        if (!body.includes('{')) {
          const selectors = top.selector.split(',').map((s) => s.trim())
          if (selectors.some(isDarkSelector)) parseDeclarations(body, result.dark)
          else if (selectors.some(isLightSelector)) parseDeclarations(body, result.light)
        }
      }
      segmentStart = i + 1
    } else if (ch === ';' && stack.length === 0) {
      segmentStart = i + 1
    }
  }

  return result
}

function resolveSimpleVar(value: string, tokens: TokenMap, depth = 0): string {
  if (depth > 8 || !value.includes('var(')) return value
  return value.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^)]+))?\)/g, (_m, name: string, fallback?: string) => {
    const resolved = tokens[name]
    if (resolved !== undefined) return resolveSimpleVar(resolved, tokens, depth + 1)
    return fallback ? resolveSimpleVar(fallback.trim(), tokens, depth + 1) : _m
  })
}

function parseNumber(value: string | undefined): number | null {
  if (!value) return null
  const num = Number.parseFloat(value)
  return Number.isFinite(num) ? num : null
}

function evalSimpleOklch(expr: string, tokens: TokenMap): OklchColor | null {
  const expanded = resolveSimpleVar(expr, tokens).trim()
  const direct = parseColor(expanded)
  if (direct) return direct

  // Support SurfaceCN's own dynamic formula:
  // oklch(<L%> calc(<C> * <scale>) <H | calc(H +- offset)>)
  if (!/^oklch\(/i.test(expanded) || !expanded.endsWith(')')) return null
  const inner = expanded.slice(expanded.indexOf('(') + 1, -1).trim()
  // Split top-level whitespace tokens (respecting nested parentheses).
  const parts: string[] = []
  let current = ''
  let paren = 0
  for (const ch of inner) {
    if (ch === '(') paren++
    else if (ch === ')') paren--
    if (/\s/.test(ch) && paren === 0) {
      if (current) parts.push(current)
      current = ''
    } else {
      current += ch
    }
  }
  if (current) parts.push(current)
  if (parts.length < 3) return null

  const evalMath = (token: string): number | null => {
    const stripped = token.replace(/^calc\((.*)\)$/, '$1').trim()
    const percent = stripped.endsWith('%')
    const raw = percent ? stripped.slice(0, -1).trim() : stripped
    // Evaluate simple numeric expressions (+, -, *)
    if (/^[+-]?[\d.]+$/.test(raw)) return Number.parseFloat(raw)
    const mul = raw.match(/^([+-]?[\d.]+)\s*\*\s*([+-]?[\d.]+)$/)
    if (mul) return Number.parseFloat(mul[1]!) * Number.parseFloat(mul[2]!)
    const add = raw.match(/^([+-]?[\d.]+)\s*([+-])\s*([+-]?[\d.]+)$/)
    if (add) {
      const a = Number.parseFloat(add[1]!)
      const b = Number.parseFloat(add[3]!)
      return add[2] === '+' ? a + b : a - b
    }
    return null
  }

  const lRaw = evalMath(parts[0]!)
  const cRaw = evalMath(parts[1]!)
  const hRaw = evalMath(parts[2]!)
  if (lRaw === null || cRaw === null || hRaw === null) return null
  const l = parts[0]!.includes('%') ? lRaw : lRaw * 100
  return { l: clean(l, 4), c: clean(Math.max(0, cRaw), 6), h: clean(((hRaw % 360) + 360) % 360, 4), alpha: 1 }
}

function readSurfaceColor(tokens: TokenMap, key: string, fallback: OklchColor): OklchColor {
  const raw = tokens[key]
  if (!raw) return fallback
  return evalSimpleOklch(raw, tokens) ?? fallback
}

function toSurfaceTone(color: OklchColor, baseHue: number, chromaDivisor: number): SurfaceTone {
  const chroma = clean(chromaDivisor > 0 ? color.c / chromaDivisor : color.c, 6)
  if (chroma === 0) return { lightness: clean(color.l, 4), chroma: 0 }
  const offset = wrapHueOffset(color.h - baseHue)
  return Math.abs(offset) < 1e-4
    ? { lightness: clean(color.l, 4), chroma }
    : { lightness: clean(color.l, 4), chroma, hueOffset: offset }
}

function extractModeParams(mode: Mode, rawTokens: TokenMap): SurfaceParams {
  const merged: TokenMap = { ...SHADCN_NEUTRAL_TOKENS[mode], ...normalizeTokenMap(rawTokens) }
  const fallback = (k: string) => parseColor(SHADCN_NEUTRAL_TOKENS[mode][k]!)!

  const page = readSurfaceColor(merged, '--background', fallback('--background'))
  const card = readSurfaceColor(merged, '--card', page)
  const popover = readSurfaceColor(merged, '--popover', card)
  const inset = readSurfaceColor(merged, '--muted', fallback('--muted'))
  const sidebar = readSurfaceColor(merged, '--sidebar', mode === 'dark' ? card : fallback('--sidebar'))

  const modal = merged['--modal'] ? readSurfaceColor(merged, '--modal', popover) : { ...popover }
  const paper = merged['--paper'] ? readSurfaceColor(merged, '--paper', card) : { ...card }
  const workspace = merged['--background-workspace']
    ? readSurfaceColor(merged, '--background-workspace', page)
    : { ...page }
  const tint = merged['--workspace-tint']
    ? readSurfaceColor(merged, '--workspace-tint', workspace)
    : { ...workspace }

  const foreground = readSurfaceColor(merged, '--foreground', fallback('--foreground'))
  const mutedForeground = readSurfaceColor(merged, '--muted-foreground', fallback('--muted-foreground'))

  const explicitHue = parseNumber(merged['--surface-hue'])
  const explicitChroma = parseNumber(merged['--surface-chroma'])
  const chromaPercent = explicitChroma !== null ? clean(explicitChroma * 100, 2) : 100
  const chromaDivisor = explicitChroma !== null && explicitChroma > 0 ? explicitChroma : 1

  const allColors = [page, card, popover, inset, sidebar, modal, paper, workspace, tint, foreground, mutedForeground]
  const hue =
    explicitHue !== null
      ? clean(((explicitHue % 360) + 360) % 360, 4)
      : circularMeanHue(allColors.map((c) => ({ hue: c.h, weight: c.c })))

  // If explicit SurfaceCN surface variables exist, prefer their exact stored chroma when chroma === 0%
  const rawSurfaceMap: Record<Surface, OklchColor> = {
    modal,
    popover,
    card,
    paper,
    page,
    sidebar,
    inset,
    workspace,
    tint,
  }

  const tones = {} as Tones
  for (const key of surfaces) {
    const explicitL = parseNumber(merged[`--surface-${key}-lightness`])
    const explicitC = parseNumber(merged[`--surface-${key}-chroma`])
    if (explicitL !== null && explicitC !== null) {
      const color = rawSurfaceMap[key]
      const offset = explicitC > 0 ? wrapHueOffset(color.h - hue) : 0
      tones[key] =
        Math.abs(offset) < 1e-4
          ? { lightness: clean(explicitL, 4), chroma: clean(explicitC, 6) }
          : { lightness: clean(explicitL, 4), chroma: clean(explicitC, 6), hueOffset: offset }
    } else {
      tones[key] = toSurfaceTone(rawSurfaceMap[key], hue, chromaDivisor)
    }
  }

  const buildTextTone = (prefix: 'foreground' | 'muted', color: OklchColor): SurfaceTone => {
    const explicitL = parseNumber(merged[`--text-${prefix}-lightness`])
    const explicitC = parseNumber(merged[`--text-${prefix}-chroma`])
    if (explicitL !== null && explicitC !== null) {
      const offset = explicitC > 0 ? wrapHueOffset(color.h - hue) : 0
      return Math.abs(offset) < 1e-4
        ? { lightness: clean(explicitL, 4), chroma: clean(explicitC, 6) }
        : { lightness: clean(explicitL, 4), chroma: clean(explicitC, 6), hueOffset: offset }
    }
    return toSurfaceTone(color, hue, chromaDivisor)
  }

  // Edge strength (--border)
  let edgeStrength = parseNumber(merged['--edge-strength'])
  if (edgeStrength === null) {
    const borderColor = merged['--border'] ? evalSimpleOklch(merged['--border'], merged) : null
    if (borderColor && borderColor.alpha < 1) {
      edgeStrength = clean(borderColor.alpha * 100, 1)
    } else if (borderColor) {
      edgeStrength = solveAlphaPercent(borderColor, foreground, page)
    } else {
      edgeStrength = 10
    }
  }

  // Field density (--input)
  let fieldDensity = parseNumber(merged['--field-density'])
  if (fieldDensity === null) {
    const inputColor = merged['--input'] ? evalSimpleOklch(merged['--input'], merged) : null
    if (inputColor && inputColor.alpha < 1) {
      fieldDensity = clean(inputColor.alpha * 100, 1)
    } else if (inputColor) {
      fieldDensity = solveAlphaPercent(inputColor, foreground, page)
    } else {
      fieldDensity = mode === 'dark' ? 15 : 10.6
    }
  }

  const inkStrength = parseNumber(merged['--ink-strength']) ?? 1

  return {
    hue,
    chroma: chromaPercent,
    inkStrength: clean(inkStrength, 4),
    fieldDensity: clean(fieldDensity, 2),
    edgeStrength: clean(edgeStrength, 2),
    surfaces: tones,
    textLadder: {
      foreground: buildTextTone('foreground', foreground),
      muted: buildTextTone('muted', mutedForeground),
    },
  }
}

/**
 * Derive `ThemeParams` from light/dark token maps (keys may include or omit leading `--`).
 */
export function fromTokens(tokens: Partial<Record<Mode, TokenMap>>): ThemeParams {
  return {
    light: extractModeParams('light', tokens.light ?? {}),
    dark: extractModeParams('dark', tokens.dark ?? {}),
  }
}

/**
 * Reverse-engineer `ThemeParams` from an existing shadcn/ui `globals.css`.
 * Missing tokens fall back to shadcn `neutral`.
 */
export function fromCss(css: string): ThemeParams {
  const blocks = parseCssBlocks(css)
  return fromTokens(blocks)
}

/**
 * Default starting parameters — equivalent to importing shadcn's official `neutral` theme.
 */
export function defaults(): ThemeParams
export function defaults(mode: Mode): SurfaceParams
export function defaults(mode?: Mode): ThemeParams | SurfaceParams {
  const theme = fromCss(SHADCN_NEUTRAL_CSS)
  return mode ? theme[mode] : theme
}
