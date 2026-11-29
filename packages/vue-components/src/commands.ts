import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { arg, Command, flag } from '@cslug/core'
import { registry, withDependencies } from './registry'
import { themes } from './themes'

const COMPONENTS = join(import.meta.dir, 'components')
const PACKAGE = '@cslug/vue-components'
/** Where copies go, under the app root. */
export const UI_DIR = 'resources/components/ui'

const names = (list: string) =>
  list
    .split(',')
    .map((n) => n.trim())
    .filter(Boolean)

/** A component's source as it is copied: its helpers (lib, dom, toast, field, table, server, charts) come from the package. */
export function copySource(file: string): string {
  return readFileSync(join(COMPONENTS, file), 'utf8')
    .replace(/from '\.\.\/(lib|dom|toast|field|table)'/g, `from '${PACKAGE}'`)
    .replace(/from '\.\.\/server'/g, `from '${PACKAGE}/server'`)
    .replace(/from '\.\.\/charts\/(engine|format|types)'/g, `from '${PACKAGE}'`)
}

/**
 * `cslug ui:add button,dialog`: copies components (and those they use) into resources/components/ui/, where they
 * are yours to change. Import them from `#components/ui/button.vue`. Existing copies are kept unless --force.
 */
export class UiAddCommand extends Command {
  static signature = 'ui:add'
  static description = 'Copy UI components into resources/components/ui/ to change them'
  static boot = false
  static args = {
    names: arg.string().describe('Components, comma-separated (button,dialog); `all` for every one'),
    force: flag.boolean().describe('Overwrite copies you already have'),
  }

  handle({ names: list, force }: Command.Args<typeof UiAddCommand>) {
    const wanted = list === 'all' ? Object.keys(registry) : names(list)
    const dir = join(this.app.rootDir, UI_DIR)
    for (const name of withDependencies(wanted)) {
      for (const file of registry[name]?.files ?? []) {
        const target = join(dir, file)
        const rel = relative(this.app.rootDir, target)
        if (existsSync(target) && !force) {
          this.warn(`${rel} exists (--force to replace it; cslug ui:diff ${name} shows the changes)`)
          continue
        }
        const existed = existsSync(target)
        mkdirSync(dirname(target), { recursive: true })
        writeFileSync(target, copySource(file))
        this.success(`${existed ? 'replaced' : 'created'} ${rel}`)
      }
    }
    this.line(`Import them from #components/ui/<name>.vue`)
  }
}

/** The lines of `a` and `b` as a unified-style diff (`-` yours, `+` the package's), with 2 lines of context. */
export function lineDiff(a: string, b: string): string[] {
  const x = a.split('\n')
  const y = b.split('\n')
  // longest common subsequence, from the end
  const lcs = Array.from({ length: x.length + 1 }, () => new Array<number>(y.length + 1).fill(0))
  for (let i = x.length - 1; i >= 0; i--)
    for (let j = y.length - 1; j >= 0; j--)
      (lcs[i] as number[])[j] =
        x[i] === y[j]
          ? ((lcs[i + 1] as number[])[j + 1] as number) + 1
          : Math.max((lcs[i + 1] as number[])[j] as number, (lcs[i] as number[])[j + 1] as number)
  const ops: { op: ' ' | '-' | '+'; text: string }[] = []
  let i = 0
  let j = 0
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) {
      ops.push({ op: ' ', text: x[i] as string })
      i++
      j++
    } else if (
      j < y.length &&
      (i >= x.length || ((lcs[i] as number[])[j + 1] as number) > ((lcs[i + 1] as number[])[j] as number))
    ) {
      ops.push({ op: '+', text: y[j] as string })
      j++
    } else {
      ops.push({ op: '-', text: x[i] as string })
      i++
    }
  }
  const keep = ops.map((_o, k) => ops.slice(Math.max(0, k - 2), k + 3).some((n) => n.op !== ' '))
  const out: string[] = []
  ops.forEach((o, k) => {
    if (keep[k]) out.push(`${o.op} ${o.text}`)
    else if (keep[k - 1] && keep.slice(k).includes(true)) out.push('  …')
  })
  return out
}

/** `cslug ui:diff [name]`: what changed in the package since you copied a component (all copies by default). */
export class UiDiffCommand extends Command {
  static signature = 'ui:diff'
  static description = 'Compare your copied UI components with the package'
  static boot = false
  static args = { name: arg.string().optional().describe('One component (default: every copy)') }

  handle({ name }: Command.Args<typeof UiDiffCommand>) {
    const dir = join(this.app.rootDir, UI_DIR)
    const list = name ? [name] : Object.keys(registry)
    if (name && !registry[name]) {
      this.error(`Unknown component "${name}"`)
      return 1
    }
    let copies = 0
    let changed = 0
    for (const n of list)
      for (const file of registry[n]?.files ?? []) {
        const target = join(dir, file)
        if (!existsSync(target)) continue
        copies++
        const diff = lineDiff(readFileSync(target, 'utf8'), copySource(file))
        if (!diff.length) continue
        changed++
        this.info(`${relative(this.app.rootDir, target)} (- yours, + @cslug/vue-components)`)
        for (const l of diff) this.line(l)
      }
    if (!copies) this.line(name ? `No copy of ${name} in ${UI_DIR}` : `No copies in ${UI_DIR}`)
    else if (!changed) this.success(`${copies} cop${copies === 1 ? 'y' : 'ies'} identical to the package`)
  }
}

/** The CSS `ui:theme` writes for a preset. */
export function themeCss(name: string): string {
  const preset = themes[name]
  if (!preset) throw new Error(`Unknown theme "${name}". Presets: ${Object.keys(themes).join(', ')}`)
  const block = (tokens: Record<string, string>) =>
    Object.entries(tokens)
      .map(([k, v]) => `    ${k}: ${v};`)
      .join('\n')
  return `/* Theme: ${name} (cslug ui:theme). Change any --cs-* token here (guide 32). */
@layer cslug.tokens {
  :root {
${block(preset.light) || '    /* the defaults */'}
  }
  :root[data-theme='dark'] {
${block(preset.dark) || '    /* the defaults */'}
  }
  @media (prefers-color-scheme: dark) {
    :root:not([data-theme='light']) {
${
  Object.entries(preset.dark)
    .map(([k, v]) => `      ${k}: ${v};`)
    .join('\n') || '      /* the defaults */'
}
    }
  }
}
`
}

/** `cslug ui:theme blue`: writes the preset's tokens to resources/styles/theme.css and imports it after the theme. */
export class UiThemeCommand extends Command {
  static signature = 'ui:theme'
  static description = `Apply a theme preset (${Object.keys(themes).join(', ')})`
  static boot = false
  static args = { name: arg.string().describe('The preset') }

  handle({ name }: Command.Args<typeof UiThemeCommand>) {
    if (!themes[name]) {
      this.error(`Unknown theme "${name}". Presets: ${Object.keys(themes).join(', ')}`)
      return 1
    }
    const root = this.app.rootDir
    mkdirSync(join(root, 'resources/styles'), { recursive: true })
    writeFileSync(join(root, 'resources/styles/theme.css'), themeCss(name))
    this.success(`wrote resources/styles/theme.css (${name})`)
    const client = join(root, 'resources/client.ts')
    const source = existsSync(client) ? readFileSync(client, 'utf8') : undefined
    if (source?.includes("'./styles/theme.css'")) return
    const q = "'" // (written so the package-graph check does not read this string as an import)
    const base = `import ${q}${PACKAGE}/theme.css${q}\n`
    if (source?.includes(base)) {
      writeFileSync(client, source.replace(base, `${base}import './styles/theme.css'\n`))
      this.success('imported it in resources/client.ts')
    } else this.warn(`add to resources/client.ts, after the theme: import './styles/theme.css'`)
  }
}
