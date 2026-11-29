import { expect, test } from 'bun:test'
import { copySource, registry } from '../src/provider'

/** The names `src/index.ts` exports (values and types), read from its source. */
async function indexExports(file: string): Promise<Set<string>> {
  const source = await Bun.file(new URL(file, import.meta.url)).text()
  const names = new Set<string>()
  for (const m of source.matchAll(/export\s+(?:type\s+)?\{([^}]*)\}/g))
    for (const part of (m[1] as string).split(',')) {
      const name = part
        .trim()
        .replace(/^type\s+/, '')
        .split(/\s+as\s+/)
        .pop()
      if (name) names.add(name)
    }
  return names
}

test('every component copied by ui:add imports only what the package exports', async () => {
  const root = await indexExports('../src/index.ts')
  const server = await indexExports('../src/server.ts')
  for (const m of (await Bun.file(new URL('../src/server.ts', import.meta.url)).text()).matchAll(
    /export (?:async )?(?:function|type|const) (\w+)/g,
  ))
    server.add(m[1] as string)
  const missing: string[] = []
  for (const entry of Object.values(registry))
    for (const file of entry.files) {
      const source = copySource(file)
      expect(source, file).not.toMatch(/from '\.\.\//) // nothing left pointing inside the package
      for (const m of source.matchAll(
        /import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+'@cslug\/vue-components(\/server)?'/g,
      )) {
        const names = m[2] ? server : root
        for (const part of (m[1] as string).split(',')) {
          const name = part
            .trim()
            .replace(/^type\s+/, '')
            .split(/\s+as\s+/)[0]
          if (name && !names.has(name)) missing.push(`${file}: ${name}`)
        }
      }
    }
  expect(missing).toEqual([])
})
