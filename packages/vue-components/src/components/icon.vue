<script lang="ts">
import { defineComponent, h, type PropType } from 'vue'
import { type IconName, icons } from '../lib'

/**
 * An icon (Lucide, 24×24, stroked with currentColor). Decorative unless it has a `label`.
 * (A render function, not a template: Vue's compiled server render lowercases SVG attributes such as `viewBox`
 * when attributes are merged; rendering the vnode keeps them.)
 */
export default defineComponent({
  name: 'Icon',
  props: {
    name: { type: String as PropType<IconName>, required: true },
    size: { type: [String, Number], default: '1em' },
    /** For an icon that means something on its own; without it the icon is decorative (aria-hidden). */
    label: { type: String, default: undefined },
    strokeWidth: { type: Number, default: 2 },
  },
  setup(props) {
    return () =>
      h('svg', {
        class: 'cs-icon',
        xmlns: 'http://www.w3.org/2000/svg',
        width: props.size,
        height: props.size,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': props.strokeWidth,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        role: props.label ? 'img' : undefined,
        'aria-label': props.label || undefined,
        'aria-hidden': props.label ? undefined : 'true',
        focusable: 'false',
        innerHTML: icons[props.name] ?? '',
      })
  },
})
</script>

<style>
@layer cslug.components {
  .cs-icon {
    flex-shrink: 0;
    vertical-align: -0.125em;
  }
}
</style>
