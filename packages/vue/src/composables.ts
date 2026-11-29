/**
 * Composables for views and components. These are the server versions; the browser build (M4b) resolves
 * `@cslug/vue` to versions with the same names and signatures.
 */
import { type AuthUser, currentApp, currentLocale, formatDate, formatMoney, Translator, t, tr } from '@cslug/core'
import { route as httpRoute, Router, type UrlOptions } from '@cslug/http'
import { renderState } from './render'
import { formatDurationIn } from './shared/format'

export type RequestInfo = {
  locale: string
  /** The signed-in user (set by @cslug/auth), or null. */
  user: AuthUser | null
  csrfToken: string
  /** First error message per field, after a failed form post. */
  errors: Record<string, string>
  /** The previous form input. */
  old: Record<string, unknown>
  /** Flashed messages (`success`, `error`, …). */
  flash: Record<string, unknown>
  url: string
  /** This page in each supported locale (for `<link rel="alternate" hreflang>`), when its route has `:locale`. */
  alternates: { locale: string; url: string }[]
  /** The CSP nonce for your own inline `<script>` / `<style>` (`csp()` from @cslug/security), or ''. */
  nonce: string
  /** What `sharePageData()` providers gave for this page. */
  shared: Record<string, unknown>
}

/**
 * Ask for a Vue package's browser script on this page (its `cslug.runtime`, built by `cslug build`): `<Assets>`
 * adds it once, and only to pages that rendered a component calling this. For packages whose components work in
 * server views with a little JavaScript (a dialog, a menu). Does nothing in the browser.
 */
export function useRuntime(packageName: string): void {
  const state = renderState()
  if (state && !state.static) state.runtimes.add(packageName)
}

/** A value shared with every page (`sharePageData(key, …)`), in a server component; islands have the same. */
export function sharedData<T = unknown>(key: string): T | undefined {
  return renderState()?.shared[key] as T | undefined
}

/** The current request, read-only, on the server. Inside a hydrated island it throws: pass props instead. */
export function useRequest(): RequestInfo {
  const ctx = renderState()?.http
  if (!ctx) {
    return {
      locale: currentLocale(),
      user: null,
      csrfToken: '',
      errors: {},
      old: {},
      flash: {},
      url: '',
      alternates: [],
      nonce: '',
      shared: renderState()?.shared ?? {},
    }
  }
  const hasSession = ctx.session.available
  const errors = hasSession
    ? Object.fromEntries(Object.entries(ctx.session.errors()).map(([k, v]) => [k, v[0] ?? '']))
    : {}
  const url = new URL(ctx.request.url)
  return {
    locale: ctx.locale,
    user: (ctx as unknown as { user?: AuthUser | null }).user ?? null,
    csrfToken: hasSession ? ctx.session.token() : '',
    errors,
    old: hasSession ? (ctx.session.old() as Record<string, unknown>) : {},
    flash: hasSession ? ctx.session.flashed() : {},
    url: url.toString(),
    alternates: alternates(ctx, url),
    nonce: ctx.nonce ?? '',
    shared: renderState()?.shared ?? {},
  }
}

function alternates(
  ctx: NonNullable<ReturnType<typeof renderState>>['http'] & object,
  url: URL,
): RequestInfo['alternates'] {
  if (!ctx.routeName || ctx.params.locale === undefined) return []
  const app = currentApp()
  const locales = app.resolve(Translator).locales
  if (!app.resolve(Router).byName(ctx.routeName)) return []
  return locales.map((locale) => ({
    locale,
    url: httpRoute(ctx.routeName as string, { ...ctx.params, locale }, { absolute: true }) + url.search,
  }))
}

/** Translations in the current locale: `t(key, params)`, `tr(translatedColumn)`, and the formatters. */
export function useT() {
  const locale = currentLocale()
  return {
    locale,
    t: (key: string, params?: Record<string, unknown>) => t(key, params, locale),
    tr: (value: Partial<Record<string, string>> | string | null | undefined) => tr(value, locale),
    formatMoney: (amount: Parameters<typeof formatMoney>[0], currency?: string) =>
      formatMoney(amount, currency, locale),
    formatDate: (value: Parameters<typeof formatDate>[0], style?: Parameters<typeof formatDate>[1]) =>
      formatDate(value, style, { locale }),
  }
}

/** A URL from a route name (same as @cslug/http's `route`; also available in the browser). */
export const route = (name: string, params?: Record<string, unknown>, options?: UrlOptions): string =>
  httpRoute(name, params, options)

/** Minutes as "2 h 30 min" (locale-aware unit names via Intl). */
export const formatDuration = (minutes: number, locale = currentLocale()): string => formatDurationIn(locale, minutes)

export { formatDate, formatMoney }
