# SurfaceCN

A dynamic surface & ink color engine built as a non-breaking upgrade for [shadcn/ui](https://ui.shadcn.com) tokens.

Instead of manually maintaining static color codes across surfaces, SurfaceCN computes your standard shadcn surface tokens (`--background`, `--card`, `--popover`, `--muted`, `--sidebar`, `--border`, `--input`, text ladder) plus optional Ink & extended surface tokens from numeric parameters — with real-time WCAG contrast, hover delta, layer order, and sRGB gamut checks.

## Principles

1. **Upgrade, not replacement.** Keeps shadcn's token names and roles intact. Existing components keep working untouched.
2. **No presets — every parameter is open.** Import your existing `globals.css` (or start from shadcn `neutral`), tune numeric parameters, and export or hand off to your coding agent.
3. **Zero runtime dependencies.** `packages/core` (`surfacecn`) runs without React, DOM, or Tailwind.
4. **One Ink system.** A single `--ink-strength` scales hover, selected, and active states uniformly across every surface.
5. **Focused scope.** Leaves `--primary`, `--secondary`, `--accent`, `--ring`, `--destructive`, `--chart-*`, and `--radius` untouched by default.

## Monorepo Layout

```text
packages/
  core/        surfacecn — zero-dependency engine (params, color math, fromCss, resolve, check, exporters)
  registry/    shadcn registry item builder (M2)
  codemod/     optional component Ink upgrade codemod (M5)
apps/
  web/         website, interactive playground (/create), /agent, and /r/* registry endpoint (M2–M4)
```

## Development

```bash
pnpm install
pnpm typecheck
pnpm test
pnpm build
```

## License

MIT
