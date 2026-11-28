import { DEFAULT_REDACT } from '@cslug/core'

/** Header names whose values are never stored (on top of keys matching the redaction fragments). */
const SECRET_HEADERS = ['authorization', 'proxy-authorization', 'cookie', 'set-cookie', 'x-csrf-token', 'x-api-key']
const STRING_LIMIT = 64 * 1024
const DEPTH_LIMIT = 8

/**
 * A JSON-safe copy for storage: keys containing a redaction fragment (`password`, `token`, … plus yours) become
 * `[redacted]`, as do secret headers; bigint → string, Date → ISO, Error → `{ name, message, stack }`, bytes → their
 * size, long strings cut, cycles and deep nesting stopped.
 */
export function redact(value: unknown, fragments: readonly string[] = []): unknown {
  const keys = [...DEFAULT_REDACT, ...fragments].map((k) => k.toLowerCase())
  const secret = (key: string) => {
    const k = key.toLowerCase()
    return SECRET_HEADERS.includes(k) || keys.some((f) => k.includes(f))
  }
  const seen = new WeakSet<object>()
  const clean = (v: unknown, depth: number): unknown => {
    if (v === null || v === undefined || typeof v === 'boolean' || typeof v === 'number') return v
    if (typeof v === 'string')
      return v.length > STRING_LIMIT ? `${v.slice(0, STRING_LIMIT)}… (${v.length} characters)` : v
    if (typeof v === 'bigint') return v.toString()
    if (typeof v === 'function' || typeof v === 'symbol') return undefined
    if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString()
    if (v instanceof Error) return { name: v.name, message: v.message, stack: v.stack }
    if (v instanceof Uint8Array || v instanceof ArrayBuffer) return `[${v.byteLength} bytes]`
    if (typeof Blob !== 'undefined' && v instanceof Blob)
      return `[${v instanceof File ? `file ${v.name}, ` : ''}${v.size} bytes]`
    if (typeof v !== 'object') return String(v)
    if (seen.has(v)) return '[circular]'
    if (depth >= DEPTH_LIMIT) return '[…]'
    seen.add(v)
    try {
      if (Array.isArray(v)) return v.map((item) => clean(item, depth + 1))
      if (v instanceof Map) return clean(Object.fromEntries(v), depth)
      if (v instanceof Set) return clean([...v], depth)
      const json = (v as { toJSON?: () => unknown }).toJSON
      if (typeof json === 'function') return clean(json.call(v), depth + 1)
      const out: Record<string, unknown> = {}
      for (const [k, item] of Object.entries(v)) out[k] = secret(k) ? '[redacted]' : clean(item, depth + 1)
      return out
    } finally {
      seen.delete(v)
    }
  }
  return clean(value, 0)
}
