export type Mode = 'light' | 'dark'

export const surfaces = [
  'modal',
  'popover',
  'card',
  'paper',
  'page',
  'sidebar',
  'inset',
  'workspace',
  'tint',
] as const

export type Surface = (typeof surfaces)[number]

/**
 * A single surface or text tone in OKLCH space.
 * - `lightness`: 0 to 100 (CSS percentage)
 * - `chroma`: 0 to 0.4 (OKLCH chroma)
 * - `hueOffset`: optional offset in degrees from `SurfaceParams.hue`
 */
export type SurfaceTone = {
  lightness: number
  chroma: number
  hueOffset?: number
}

export type Tones = Record<Surface, SurfaceTone>

export type TextLadder = {
  foreground: SurfaceTone
  muted: SurfaceTone
}

export type SurfaceParams = {
  /** Base hue in degrees [0, 360). */
  hue: number
  /** Global chroma multiplier as a percentage (100 = 1x, 0 = achromatic). */
  chroma: number
  /** Global Ink multiplier (1 = default weights 7% / 9.5% / 11.5%). */
  inkStrength: number
  /** Input field density percentage (mix of foreground over surface). */
  fieldDensity: number
  /** Border / edge strength percentage (mix of foreground over surface). */
  edgeStrength: number
  /** Per-layer surface tones. */
  surfaces: Tones
  /** Foreground and muted-foreground tones. */
  textLadder: TextLadder
}

export type ThemeParams = Record<Mode, SurfaceParams>

export type GapEntry = {
  gap: number
  chroma: number
  hueOffset?: number
}

export type Gaps = Record<Exclude<Surface, 'page'>, GapEntry>

export type TokenMap = Record<string, string>

export type ResolvedTokens = {
  /** Engine control variables (--surface-*, --text-*, --ink-*-weight, etc.). */
  variables: TokenMap
  /** Standard shadcn/ui surface & text tokens. */
  shadcn: TokenMap
  /** SurfaceCN extension tokens (--ink-*, --modal, --paper, --background-workspace, --workspace-tint). */
  extensions: TokenMap
  /** Combined map of variables, shadcn, and extensions. */
  all: TokenMap
}

export type ResolveOptions = {
  /**
   * Optional "lightweight" mode: maps `--accent` to an opaque Ink fill over `--background`
   * so stock `hover:bg-accent` components follow `--ink-strength` without editing component files.
   * Defaults to `false` (leaves `--accent` untouched).
   */
  accentInk?: boolean
}

export type CheckId =
  | 'contrast'
  | 'primary-contrast'
  | 'hover'
  | 'field'
  | 'order'
  | 'gradient'
  | 'edge'
  | 'gamut'

export type CheckLevel = 'pass' | 'warning' | 'error'

export type Check = {
  id: CheckId
  level: CheckLevel
  value?: number
  surfaces?: Surface[]
}

export type CheckOptions = {
  /** Scan across 0..359° in increments of `hueStep` degrees (default: true). */
  sweepHue?: boolean
  /** Degree increment when `sweepHue` is true (default: 3). */
  hueStep?: number
}

export type OklchColor = {
  /** Lightness in 0..100 */
  l: number
  /** Chroma >= 0 */
  c: number
  /** Hue in 0..360 */
  h: number
  /** Alpha in 0..1 */
  alpha: number
}

export type CssValue = string | { [key: string]: CssValue }

export type RegistryThemeItem = {
  $schema: string
  name: string
  type: 'registry:theme'
  title: string
  description: string
  cssVars: {
    theme: Record<string, string>
    light: Record<string, string>
    dark: Record<string, string>
  }
  css?: Record<string, CssValue>
}
