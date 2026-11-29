/**
 * What `cslug ui:add <name>` copies: each component's files (under src/components/) and the components it uses,
 * copied along with it. Names are the kebab-case file names.
 */
export type RegistryEntry = { files: string[]; requires?: string[] }

export const registry: Record<string, RegistryEntry> = {
  alert: { files: ['alert.vue'], requires: ['icon'] },
  avatar: { files: ['avatar.vue'] },
  badge: { files: ['badge.vue'] },
  button: { files: ['button.vue'], requires: ['spinner'] },
  card: { files: ['card.vue'] },
  icon: { files: ['icon.vue'] },
  kbd: { files: ['kbd.vue'] },
  separator: { files: ['separator.vue'] },
  skeleton: { files: ['skeleton.vue'] },
  spinner: { files: ['spinner.vue'] },
  'theme-script': { files: ['theme-script.vue'] },
  'theme-toggle': { files: ['theme-toggle.vue'], requires: ['icon'] },
  'visually-hidden': { files: ['visually-hidden.vue'] },
}

/** A name and everything it requires, each once, dependencies first. */
export function withDependencies(names: string[]): string[] {
  const out: string[] = []
  const visit = (name: string) => {
    if (out.includes(name)) return
    const entry = registry[name]
    if (!entry) throw new Error(`Unknown component "${name}". Available: ${Object.keys(registry).join(', ')}`)
    for (const dep of entry.requires ?? []) visit(dep)
    out.push(name)
  }
  for (const name of names) visit(name)
  return out
}
