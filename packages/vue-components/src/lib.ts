/**
 * Helpers the components share. A component copied by `cslug ui:add` imports them from `@cslug/vue-components`
 * (its `'../lib'` import is rewritten), so a copy keeps working and keeps getting fixes to the behaviour.
 */
import { useRequest } from '@cslug/vue'
import { pageCsrfToken } from './dom'

export { type IconName, icons } from './icons'
export { applyStoredTheme, storedTheme, type Theme, toggleTheme } from './theme'

/** Join class names, skipping empty ones: `cx('a', on && 'b')`. */
export const cx = (...parts: (string | false | null | undefined)[]): string => parts.filter(Boolean).join(' ')

type VariantMap = Record<string, Record<string, string>>
type Choice<V extends VariantMap> = { [K in keyof V]?: (keyof V[K] & string) | null }

/**
 * Props → class names (the idea of CVA, without a dependency): `variants('cs-button', { size: { sm: 'cs-button--sm' } },
 * { size: 'md' })`. The returned function takes the chosen values (and an extra `class`) and returns the classes.
 */
export function variants<V extends VariantMap>(
  base: string,
  map: V,
  defaults: Choice<V> = {},
): (choice?: Choice<V> & { class?: string | null }) => string {
  return (choice = {}) => {
    const out = [base]
    for (const key of Object.keys(map) as (keyof V & string)[]) {
      const value = choice[key] ?? defaults[key]
      const cls = value ? map[key]?.[value] : undefined
      if (cls) out.push(cls)
    }
    if (choice.class) out.push(choice.class)
    return out.join(' ')
  }
}

/** Initials for an avatar without a picture: "Ada Lovelace" → "AL". */
export function initials(name: string | null | undefined): string {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean)
  if (!words.length) return '?'
  const first = words[0]?.[0] ?? ''
  const last = words.length > 1 ? (words[words.length - 1]?.[0] ?? '') : ''
  return (first + last).toUpperCase()
}

/**
 * The CSRF token for a form a component renders: from the request on the server, from the page in the browser (the
 * same value, so a hydrated island matches its server HTML).
 */
export function csrfToken(): string {
  if (typeof document !== 'undefined') return pageCsrfToken()
  try {
    return useRequest().csrfToken
  } catch {
    return ''
  }
}

/** A form's method attribute and the `_method` field that spoofs PUT, PATCH and DELETE (guide 06). */
export function formMethod(method: string | undefined): { method: 'get' | 'post'; spoof?: string } {
  const m = (method ?? 'post').toLowerCase()
  if (m === 'get' || m === 'post') return { method: m }
  return { method: 'post', spoof: m.toUpperCase() }
}
