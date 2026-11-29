import type { ObservationKind } from '@cslug/core'

type Data = Record<string, unknown>
const str = (v: unknown) => (v === undefined || v === null ? '' : String(v))
const oneLine = (s: string, max = 160) => {
  const line = s.replace(/\s+/g, ' ').trim()
  return line.length > max ? `${line.slice(0, max - 1)}…` : line
}
const addresses = (list: unknown) =>
  Array.isArray(list)
    ? list.map((a) => (typeof a === 'string' ? a : str((a as { address?: string }).address))).join(', ')
    : ''

/** The line shown in lists, and the tags used to filter (`status:4xx`, `slow`, `failed`, `miss`, `error`…). */
export function describeEntry(
  kind: ObservationKind,
  data: Data,
  options: { slowQueryMs: number; slowRequestMs: number },
): { summary: string; tags: string[] } {
  const tags: string[] = []
  const tagIf = (condition: unknown, tag: string) => condition && tags.push(tag)
  switch (kind) {
    case 'request': {
      const status = Number(data.status)
      tags.push(`status:${Math.floor(status / 100)}xx`)
      tagIf(Number(data.ms) > options.slowRequestMs, 'slow')
      return { summary: `${str(data.method)} ${str(data.path)} → ${status} · ${str(data.ms)} ms`, tags }
    }
    case 'exception':
      tags.push(`status:${Math.floor(Number(data.status) / 100)}xx`)
      return { summary: oneLine(`${str(data.class)}: ${str(data.message)}`), tags }
    case 'query':
      tagIf(Number(data.ms) > options.slowQueryMs, 'slow')
      tagIf(data.error, 'failed')
      return { summary: oneLine(str(data.sql)), tags }
    case 'event':
      return { summary: str(data.name), tags }
    case 'job':
    case 'schedule':
    case 'notification':
    case 'ai':
      tags.push(str(data.status))
      tagIf(data.status === 'failed', 'failed')
      return {
        summary: oneLine(
          kind === 'notification'
            ? `${str(data.type)} via ${str(data.channel)} (${str(data.status)})`
            : kind === 'ai'
              ? `${str(data.agent)} · ${str(data.model)} (${str(data.status)})`
              : `${str(data.name)} (${str(data.status)})`,
        ),
        tags,
      }
    case 'mail':
      tagIf(data.queued, 'queued')
      return { summary: oneLine(`${str(data.subject)} → ${addresses(data.to)}`), tags }
    case 'log':
      tags.push(str(data.level))
      return { summary: oneLine(`[${str(data.level)}] ${str(data.msg)}`), tags }
    case 'cache':
      tagIf(data.hit === true, 'hit')
      tagIf(data.hit === false, 'miss')
      return { summary: oneLine(`${str(data.operation)} ${str(data.key)}`), tags }
    case 'http_client':
      tagIf(data.error || Number(data.status) >= 400, 'failed')
      return {
        summary: oneLine(`${str(data.method)} ${str(data.url)} → ${data.error ? 'error' : str(data.status)}`),
        tags,
      }
    case 'view':
      return { summary: str(data.component), tags }
    case 'flag':
      tagIf(data.source === 'resolver', 'resolved')
      return { summary: oneLine(`${str(data.name)} = ${JSON.stringify(data.value)} for ${str(data.scope)}`), tags }
    case 'realtime':
      tagIf(data.denied === true, 'denied')
      return {
        summary: oneLine(`${str(data.operation)} ${str(data.channel)}${data.event ? ` ${str(data.event)}` : ''}`),
        tags,
      }
  }
}
