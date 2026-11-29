/**
 * @cslug/flags/vue: flags in views and islands. `useFlag(NewCheckout)` reads the value the server resolved for the
 * signed-in user, for the flags listed in `config/flags.ts` `share`; `<Flag :flag="NewCheckout">` shows its slot
 * when it is on. No server code is imported, so islands can use it.
 */
import { sharedData } from '@cslug/vue'
import { defineComponent, type PropType } from 'vue'
import type { FlagRef, FlagValue } from './define'
import type { ValueOf } from './flags'

const nameOf = (flag: FlagRef) => (typeof flag === 'string' ? flag : flag.name)

/**
 * The flag's value for this page's user, or `undefined` when it is not in `share`. In an island, name it and import
 * only its type, so no server code reaches the browser:
 * `import type { CheckoutColor } from '#app/flags'` then `useFlag<typeof CheckoutColor>('checkout-color')`.
 */
export function useFlag<R extends FlagRef = string>(flag: R | string): ValueOf<R> | undefined {
  return sharedData<Record<string, FlagValue>>('flags')?.[nameOf(flag)] as ValueOf<R> | undefined
}

/** Whether a shared flag is on (truthy) for this page's user. */
export function useFlagActive(flag: FlagRef): boolean {
  return Boolean(useFlag(flag))
}

/**
 * `<Flag :flag="NewCheckout">new</Flag>`, `<Flag :flag="CheckoutColor" value="green">…<template #else>…</template></Flag>`:
 * the default slot when the flag is on (or equals `value`), else the `else` slot.
 */
export const Flag = defineComponent({
  name: 'FeatureFlag',
  props: {
    flag: { type: [String, Object] as PropType<FlagRef>, required: true },
    value: { type: [String, Number, Boolean] as PropType<string | number | boolean>, default: undefined },
  },
  setup(props, { slots }) {
    // read during setup: on the server the page's shared data is only reachable here (the SSR context)
    const current = useFlag(props.flag)
    return () => {
      const on = props.value === undefined ? Boolean(current) : current === props.value
      return on ? slots.default?.() : slots.else?.()
    }
  },
})
