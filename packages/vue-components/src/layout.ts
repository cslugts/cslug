/**
 * Layout primitives (render functions; their CSS is in theme.css, as they are used on every page).
 */
import { defineComponent, h, type PropType } from 'vue'

/** A CSS length: a number is a step of 0.25rem (`gap="4"` = 1rem), anything else is used as it is. */
export const space = (v: string | number | undefined, fallback: string) =>
  v === undefined ? fallback : typeof v === 'number' || /^\d+(\.\d+)?$/.test(v) ? `${Number(v) * 0.25}rem` : v

const BREAKPOINTS = ['sm', 'md', 'lg', 'xl'] as const

/** `"1 md:2 xl:4"` → `{ '--cs-cols': 1, '--cs-cols-md': 2, '--cs-cols-xl': 4 }` (each breakpoint inherits the one below). */
export function columns(spec: string | number): Record<string, string> {
  const out: Record<string, string> = {}
  let last = '1'
  const given: Record<string, string> = {}
  for (const part of String(spec).trim().split(/\s+/)) {
    const [bp, n] = part.includes(':') ? part.split(':') : ['base', part]
    given[bp as string] = n as string
  }
  last = given.base ?? '1'
  out['--cs-cols'] = last
  for (const bp of BREAKPOINTS) {
    last = given[bp] ?? last
    out[`--cs-cols-${bp}`] = last
  }
  return out
}

const tag = { type: String, default: 'div' }

/** Columns, per breakpoint: `<Grid cols="1 md:2 xl:4" gap="6">`. */
export const Grid = defineComponent({
  name: 'Grid',
  props: {
    cols: { type: [String, Number], default: '1 md:2' },
    gap: { type: [String, Number], default: undefined },
    as: tag,
  },
  setup(props, { slots }) {
    return () =>
      h(
        props.as,
        { class: 'cs-grid', style: { ...columns(props.cols), '--cs-gap': space(props.gap, '1rem') } },
        slots.default?.(),
      )
  },
})

/** Children one under the other. */
export const Stack = defineComponent({
  name: 'Stack',
  props: {
    gap: { type: [String, Number], default: undefined },
    align: { type: String as PropType<'start' | 'center' | 'end' | 'stretch'>, default: 'stretch' },
    as: tag,
  },
  setup(props, { slots }) {
    return () =>
      h(
        props.as,
        { class: 'cs-stack', style: { '--cs-gap': space(props.gap, '1rem'), alignItems: props.align } },
        slots.default?.(),
      )
  },
})

/** Children in a row that wraps (buttons, badges). */
export const Cluster = defineComponent({
  name: 'Cluster',
  props: {
    gap: { type: [String, Number], default: undefined },
    align: { type: String, default: 'center' },
    justify: { type: String, default: 'flex-start' },
    as: tag,
  },
  setup(props, { slots }) {
    return () =>
      h(
        props.as,
        {
          class: 'cs-cluster',
          style: { '--cs-gap': space(props.gap, '0.5rem'), alignItems: props.align, justifyContent: props.justify },
        },
        slots.default?.(),
      )
  },
})

/** A main column and a side column (`side` wide), stacked on small screens; `reverse` puts the side first. */
export const Split = defineComponent({
  name: 'Split',
  props: {
    side: { type: String, default: '18rem' },
    gap: { type: [String, Number], default: undefined },
    reverse: Boolean,
  },
  setup(props, { slots }) {
    return () =>
      h(
        'div',
        {
          class: ['cs-split', props.reverse && 'cs-split--reverse'],
          style: { '--cs-side': props.side, '--cs-gap': space(props.gap, '1.5rem') },
        },
        [
          h('div', { class: 'cs-split__main' }, slots.default?.()),
          h('div', { class: 'cs-split__side' }, slots.side?.()),
        ],
      )
  },
})

/** A centred column of at most `size`. */
export const Container = defineComponent({
  name: 'Container',
  props: { size: { type: String as PropType<'sm' | 'md' | 'lg' | 'xl' | 'full'>, default: 'lg' }, as: tag },
  setup(props, { slots }) {
    return () => h(props.as, { class: ['cs-container', `cs-container--${props.size}`] }, slots.default?.())
  },
})
