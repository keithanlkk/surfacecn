import { readFileSync } from 'node:fs'

const fixturePath = new URL('../tests/fixtures/shadcn-base-colors.json', import.meta.url)
const fixture = JSON.parse(readFileSync(fixturePath, 'utf8'))

const keys = [
  'background',
  'foreground',
  'card',
  'card-foreground',
  'popover',
  'popover-foreground',
  'muted',
  'muted-foreground',
  'border',
  'input',
  'sidebar',
  'sidebar-foreground',
  'sidebar-border',
]

let drift = 0

for (const [name, expected] of Object.entries(fixture)) {
  const res = await fetch(`https://ui.shadcn.com/r/colors/${name}.json`)
  if (!res.ok) {
    console.error(`Failed to fetch shadcn color "${name}": HTTP ${res.status}`)
    process.exit(1)
  }
  const live = await res.json()
  for (const mode of ['light', 'dark']) {
    for (const key of keys) {
      const actual = live.cssVarsV4?.[mode]?.[key]
      const snap = expected[mode]?.[key]
      if (actual !== snap) {
        console.error(`Drift in ${name}.${mode}.${key}: snapshot="${snap}" live="${actual}"`)
        drift++
      }
    }
  }
}

if (drift > 0) {
  console.error(`\nFound ${drift} drift(s) against live shadcn/ui base colors.`)
  process.exit(1)
}

console.log(`Verified ${Object.keys(fixture).length} shadcn/ui base colors match live registry.`)
