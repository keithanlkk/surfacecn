import { clean } from './color.js'
import type { GapEntry, Gaps, Mode, Surface, SurfaceTone, Tones } from './types.js'

function makeTone(lightness: number, chroma: number, hueOffset?: number): SurfaceTone {
  return hueOffset !== undefined && hueOffset !== 0
    ? { lightness, chroma, hueOffset }
    : { lightness, chroma }
}

function makeGap(gap: number, chroma: number, hueOffset?: number): GapEntry {
  return hueOffset !== undefined && hueOffset !== 0
    ? { gap, chroma, hueOffset }
    : { gap, chroma }
}

/**
 * Convert absolute per-surface lightness tones into relative chain gaps anchored at `page`.
 * Supports lossless round-tripping through `fromGaps()`, including negative/inverted gaps.
 */
export function toGaps(s: Tones, mode: Mode): Gaps {
  function gap(key: Surface, anchor: Surface, direction = 1): GapEntry {
    const diff = clean(direction * (s[key].lightness - s[anchor].lightness), 10)
    return makeGap(diff, s[key].chroma, s[key].hueOffset)
  }

  return {
    modal: gap('modal', 'popover'),
    popover: gap('popover', 'card'),
    card: gap('card', 'page'),
    paper: gap('paper', 'card'),
    sidebar: gap('sidebar', 'page', -1),
    inset: gap('inset', 'page', -1),
    workspace: gap('workspace', 'inset', -1),
    tint: gap('tint', mode === 'dark' ? 'page' : 'workspace', -1),
  }
}

/**
 * Reconstruct absolute per-surface tones from `page` and relative `gaps`.
 */
export function fromGaps(page: SurfaceTone, gaps: Gaps, mode: Mode): Tones {
  function offset(anchor: SurfaceTone, entry: GapEntry, direction = 1): SurfaceTone {
    const lightness = Math.max(0, Math.min(100, clean(anchor.lightness + direction * entry.gap, 10)))
    return makeTone(lightness, entry.chroma, entry.hueOffset)
  }

  const card = offset(page, gaps.card)
  const popover = offset(card, gaps.popover)
  const modal = offset(popover, gaps.modal)
  const paper = offset(card, gaps.paper)
  const sidebar = offset(page, gaps.sidebar, -1)
  const inset = offset(page, gaps.inset, -1)
  const workspace = offset(inset, gaps.workspace, -1)
  const tint = offset(mode === 'dark' ? page : workspace, gaps.tint, -1)

  return {
    modal,
    popover,
    card,
    paper,
    page: makeTone(page.lightness, page.chroma, page.hueOffset),
    sidebar,
    inset,
    workspace,
    tint,
  }
}
