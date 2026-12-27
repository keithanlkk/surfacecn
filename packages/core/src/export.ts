import { resolve } from './resolve.js'
import type {
  Mode,
  RegistryThemeItem,
  ResolveOptions,
  ResolvedTokens,
  SurfaceParams,
  ThemeParams,
  TokenMap,
} from './types.js'

export type ToCssOptions = ResolveOptions & {
  selectors?: Record<Mode, string>
}

export type ToTailwindThemeOptions = {
  /** Also include standard shadcn `@theme inline` color mappings (default: false). */
  includeStandard?: boolean
}

export type ToRegistryItemOptions = ResolveOptions & {
  name?: string
  title?: string
  description?: string
  /** Include `.surface-ink` helper utility CSS rule (default: true). */
  includeInkUtility?: boolean
}

const EXTENSION_THEME_VARS: Record<string, string> = {
  'color-ink-hover': 'var(--ink-hover)',
  'color-ink-selected': 'var(--ink-selected)',
  'color-ink-active': 'var(--ink-active)',
  'color-modal': 'var(--modal)',
  'color-paper': 'var(--paper)',
  'color-background-workspace': 'var(--background-workspace)',
  'color-workspace-tint': 'var(--workspace-tint)',
}

const STANDARD_THEME_VARS: Record<string, string> = {
  'color-background': 'var(--background)',
  'color-foreground': 'var(--foreground)',
  'color-card': 'var(--card)',
  'color-card-foreground': 'var(--card-foreground)',
  'color-popover': 'var(--popover)',
  'color-popover-foreground': 'var(--popover-foreground)',
  'color-muted': 'var(--muted)',
  'color-muted-foreground': 'var(--muted-foreground)',
  'color-border': 'var(--border)',
  'color-input': 'var(--input)',
  'color-sidebar': 'var(--sidebar)',
  'color-sidebar-foreground': 'var(--sidebar-foreground)',
  'color-sidebar-border': 'var(--sidebar-border)',
}

function isSurfaceParams(value: SurfaceParams | ResolvedTokens | TokenMap): value is SurfaceParams {
  return 'surfaces' in value && 'textLadder' in value
}

function isResolvedTokens(value: SurfaceParams | ResolvedTokens | TokenMap): value is ResolvedTokens {
  return 'variables' in value && 'shadcn' in value && 'extensions' in value && 'all' in value
}

function toTokenMap(
  mode: Mode,
  input: SurfaceParams | ResolvedTokens | TokenMap,
  options: ResolveOptions,
): TokenMap {
  if (isSurfaceParams(input)) return resolve(mode, input, options).all
  if (isResolvedTokens(input)) return input.all
  return input
}

/**
 * Emit CSS custom property blocks for light and dark modes.
 */
export function toCss(
  input: ThemeParams | Record<Mode, ResolvedTokens | TokenMap>,
  options: ToCssOptions = {},
): string {
  const selectors = options.selectors ?? { light: ':root', dark: '.dark' }
  return (['light', 'dark'] as const)
    .map((mode) => {
      const tokens = toTokenMap(mode, input[mode], options)
      const body = Object.entries(tokens)
        .map(([k, v]) => `  ${k}: ${v};`)
        .join('\n')
      return `${selectors[mode]} {\n${body}\n}`
    })
    .join('\n\n')
}

/**
 * Emit Tailwind v4 `@theme inline` mappings for SurfaceCN extension tokens
 * (so `bg-ink-hover`, `bg-modal`, `bg-paper`, `bg-background-workspace`, etc. work out of the box).
 */
export function toTailwindTheme(options: ToTailwindThemeOptions = {}): string {
  const entries = options.includeStandard
    ? { ...STANDARD_THEME_VARS, ...EXTENSION_THEME_VARS }
    : EXTENSION_THEME_VARS
  const body = Object.entries(entries)
    .map(([k, v]) => `  --${k}: ${v};`)
    .join('\n')
  return `@theme inline {\n${body}\n}`
}

function stripLeadingDashes(tokens: TokenMap): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(tokens)) {
    out[k.startsWith('--') ? k.slice(2) : k] = v
  }
  return out
}

/**
 * Generate a shadcn `registry:theme` item JSON payload ready for `npx shadcn@latest add`.
 */
export function toRegistryItem(
  theme: ThemeParams,
  options: ToRegistryItemOptions = {},
): RegistryThemeItem {
  const light = resolve('light', theme.light, options)
  const dark = resolve('dark', theme.dark, options)
  const includeInkUtility = options.includeInkUtility ?? true

  const item: RegistryThemeItem = {
    $schema: 'https://ui.shadcn.com/schema/registry-item.json',
    name: options.name ?? 'surfacecn',
    type: 'registry:theme',
    title: options.title ?? 'SurfaceCN Theme',
    description:
      options.description ??
      'Dynamic surface and ink tokens built as a non-breaking upgrade for shadcn/ui.',
    cssVars: {
      theme: { ...EXTENSION_THEME_VARS },
      light: stripLeadingDashes(light.all),
      dark: stripLeadingDashes(dark.all),
    },
  }

  if (includeInkUtility) {
    item.css = {
      '@utility surface-ink': {
        '&:where(:not(:disabled, [aria-disabled="true"], [data-disabled]))': {
          '@media (hover: hover)': {
            '&:hover': {
              'background-color': 'var(--ink-hover)',
            },
          },
          '&:is([aria-expanded="true"], [aria-pressed="true"], [aria-current="page"], [data-state="open"], [data-highlighted])':
            {
              'background-color': 'var(--ink-selected)',
            },
          '&:active': {
            'background-color': 'var(--ink-active)',
          },
        },
      },
    }
  }

  return item
}
