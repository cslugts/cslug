/**
 * Actions on records: on the ones selected in the list (bulk), or on one from its page. `handle()` runs them now;
 * `queue(Job)` dispatches a job with `{ ids, fields, by }`. The policy's method with the action's name decides who
 * may run it, record by record.
 */
import type { Field } from './field'

export type ActionContext = {
  /** The resource's repository. */
  repo: unknown
  /** The fields asked in the confirm dialog, validated. */
  input: Record<string, unknown>
  /** The request. */
  ctx: unknown
}

/** A job class, as far as actions use it (`@cslug/queue`'s `Job`). */
type JobLike = { dispatch(payload: { ids: string[]; fields: Record<string, unknown>; by: string | null }): unknown }

export type ActionSpec = {
  name: string
  label: string
  confirm?: string
  variant: 'primary' | 'danger'
  fields: ReturnType<Field['spec']>[]
}

export class Action<R = Record<string, unknown>> {
  label: string
  confirmText?: string
  variant: 'primary' | 'danger'
  inputs: Field[] = []
  run?: (rows: R[], context: ActionContext) => unknown
  job?: JobLike

  constructor(
    readonly name: string,
    options: { label?: string; confirm?: string; variant?: 'primary' | 'danger' } = {},
  ) {
    this.label = options.label ?? name.replace(/^\w/, (c) => c.toUpperCase())
    this.confirmText = options.confirm
    this.variant = options.variant ?? 'primary'
  }

  /** Fields asked before it runs (in the confirm dialog). */
  fields(list: Field[]): this {
    this.inputs = list
    return this
  }

  /** Run it now; return a message for the toast (default: "<label>: n done"). */
  handle(fn: (rows: R[], context: ActionContext) => unknown): this {
    this.run = fn
    return this
  }

  /** Dispatch a job with `{ ids, fields, by }` instead (slow work: emails, exports). */
  queue(job: JobLike): this {
    this.job = job
    return this
  }

  spec(): ActionSpec {
    return {
      name: this.name,
      label: this.label,
      confirm: this.confirmText,
      variant: this.variant,
      fields: this.inputs.map((f) => f.spec()),
    }
  }
}

/** `action('suspend', { label, confirm, variant }).handle(…)` or `.queue(Job)`. */
export const action = <R = Record<string, unknown>>(
  name: string,
  options?: { label?: string; confirm?: string; variant?: 'primary' | 'danger' },
) => new Action<R>(name, options)
