/**
 * What `Form` and `Field` give the controls inside them. A control (Input, Select, Checkbox…) reads its id, name,
 * ARIA links and value from the `Field` around it:
 *
 * - with a `useForm()` form (an island): the value is `form.data[name]`, its error `form.errors[name]`, and it is
 *   checked when it loses focus (live validation, guide 07);
 * - without (a server view): the value is the old input and the error the one flashed by the last failed post, so a
 *   plain HTML form keeps what was typed after a 422 redirect;
 * - outside a `Field`, a control is a plain one: `v-model`, `name`, `id` as you give them.
 */
import { useRequest } from '@cslug/vue'
import { type ComputedRef, computed, type InjectionKey, inject, provide } from 'vue'

/** The parts of a `useForm()` form the components use. */
export type FormLike = {
  data: Record<string, unknown>
  errors: Record<string, string | undefined>
  error?: string | null
  processing: boolean
  validate?: (fields?: string | string[]) => Promise<boolean> | unknown
  touch?: (...fields: string[]) => unknown
}

export type FormContext = {
  form?: FormLike
  /** Server view: errors and old input of the last failed post. */
  errors: Record<string, string>
  old: Record<string, unknown>
}

export type FieldContext = {
  id: string
  name: string
  describedBy: ComputedRef<string | undefined>
  error: ComputedRef<string | undefined>
  labelId: string
}

export const FORM: InjectionKey<FormContext> = Symbol('cs-form')
export const FIELD: InjectionKey<FieldContext> = Symbol('cs-field')

/** The request's errors and old input (server only; in an island there is none). */
export function serverInput(): { errors: Record<string, string>; old: Record<string, unknown> } {
  try {
    const request = useRequest()
    return { errors: request.errors ?? {}, old: request.old ?? {} }
  } catch {
    return { errors: {}, old: {} }
  }
}

/** `a.b.c` in nested data. */
export function getPath(data: Record<string, unknown> | undefined, path: string): unknown {
  let value: unknown = data
  for (const key of path.split('.')) value = (value as Record<string, unknown> | undefined)?.[key]
  return value
}

export function setPath(data: Record<string, unknown>, path: string, value: unknown): void {
  const keys = path.split('.')
  let target = data
  for (const key of keys.slice(0, -1)) {
    if (!target[key] || typeof target[key] !== 'object') target[key] = {}
    target = target[key] as Record<string, unknown>
  }
  target[keys[keys.length - 1] as string] = value
}

export function provideForm(form: FormLike | undefined): FormContext {
  const context: FormContext = { form, ...(form ? { errors: {}, old: {} } : serverInput()) }
  provide(FORM, context)
  return context
}

/** The form and field around a control, and how it binds its value. */
export function useControl(props: { modelValue?: unknown; name?: string; id?: string }, emit: (v: unknown) => void) {
  const form = inject(FORM, undefined)
  const field = inject(FIELD, undefined)
  const name = props.name ?? field?.name
  const id = props.id ?? field?.id
  const bound = computed(() => form?.form && name !== undefined)
  const value = computed({
    get: () => {
      if (props.modelValue !== undefined) return props.modelValue
      if (bound.value) return getPath(form?.form?.data, name as string)
      return name ? getPath(form?.old, name) : undefined
    },
    set: (v: unknown) => {
      emit(v)
      if (bound.value && props.modelValue === undefined)
        setPath(form?.form?.data as Record<string, unknown>, name as string, v)
    },
  })
  const onBlur = () => {
    if (!bound.value || !name) return
    form?.form?.touch?.(name)
    void form?.form?.validate?.(name)
  }
  const attrs = computed(() => ({
    id,
    name,
    'aria-invalid': field?.error.value ? ('true' as const) : undefined,
    'aria-describedby': field?.describedBy.value,
  }))
  return { value, onBlur, attrs, field, form }
}
