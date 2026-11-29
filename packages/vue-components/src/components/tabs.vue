<script lang="ts">
import { useRuntime } from '@cslug/vue'
import { defineComponent, Fragment, h, ref, useId, type VNode, watch } from 'vue'
import { nextTab } from '../dom'
import Tab from './tab.vue'

/** The `Tab` vnodes among the default slot's children (through fragments and v-for). */
function tabsOf(nodes: VNode[] | undefined): VNode[] {
  const out: VNode[] = []
  for (const n of nodes ?? []) {
    if (n.type === Tab) out.push(n)
    else if (n.type === Fragment && Array.isArray(n.children)) out.push(...tabsOf(n.children as VNode[]))
  }
  return out
}

/**
 * Tabs: a tab list and one panel per `Tab`. Arrow keys move between tabs (Home, End too). In a server view the
 * component script switches them (`remember` keeps the tab in the URL hash); in an island, `v-model` is the index.
 */
export default defineComponent({
  name: 'Tabs',
  props: {
    modelValue: { type: Number, default: undefined },
    /** Start on this tab (index), when not controlled. */
    defaultIndex: { type: Number, default: 0 },
    /** Keep the selected tab in the URL hash (`#<id>=<index>`): a reload or a shared link opens it. */
    remember: { type: String, default: undefined },
    vertical: Boolean,
    label: { type: String, default: undefined },
  },
  emits: { 'update:modelValue': (_index: number) => true },
  setup(props, { slots, emit }) {
    useRuntime('@cslug/vue-components')
    const id = `cs-tabs-${useId()}`
    const active = ref(props.modelValue ?? props.defaultIndex)
    watch(
      () => props.modelValue,
      (v) => {
        if (v !== undefined) active.value = v
      },
    )
    const buttons: HTMLElement[] = []
    const select = (i: number, focus = false) => {
      active.value = i
      emit('update:modelValue', i)
      if (focus) buttons[i]?.focus()
    }
    return () => {
      const tabs = tabsOf(slots.default?.())
      const count = tabs.length
      const current = Math.min(active.value, Math.max(0, count - 1))
      return h(
        'div',
        {
          class: ['cs-tabs', props.vertical && 'cs-tabs--vertical'],
          'data-cs-tabs': props.remember ?? '',
        },
        [
          h(
            'div',
            {
              class: 'cs-tabs__list',
              role: 'tablist',
              'aria-label': props.label,
              'aria-orientation': props.vertical ? 'vertical' : undefined,
              onKeydown: (event: KeyboardEvent) => {
                const next = nextTab(event.key, current, count, props.vertical)
                if (next < 0) return
                event.preventDefault()
                select(next, true)
              },
            },
            tabs.map((tab, i) =>
              h(
                'button',
                {
                  ref: (el: unknown) => {
                    buttons[i] = el as HTMLElement
                  },
                  type: 'button',
                  role: 'tab',
                  id: `${id}-tab-${i}`,
                  class: 'cs-tabs__tab',
                  'aria-selected': String(i === current),
                  'aria-controls': `${id}-panel-${i}`,
                  tabindex: i === current ? 0 : -1,
                  disabled: (tab.props as { disabled?: boolean } | null)?.disabled || undefined,
                  onClick: () => select(i),
                },
                String((tab.props as { title?: string } | null)?.title ?? ''),
              ),
            ),
          ),
          ...tabs.map((tab, i) =>
            h(
              'div',
              {
                class: 'cs-tabs__panel',
                role: 'tabpanel',
                id: `${id}-panel-${i}`,
                'aria-labelledby': `${id}-tab-${i}`,
                tabindex: 0,
                hidden: i !== current || undefined,
              },
              [tab],
            ),
          ),
        ],
      )
    }
  },
})
</script>

<style>
@layer cslug.components {
  .cs-tabs { font-family: var(--cs-font); }
  .cs-tabs--vertical { display: flex; gap: 1.5rem; }
  .cs-tabs__list {
    display: flex;
    gap: 0.25rem;
    border-bottom: 1px solid var(--cs-border);
    overflow-x: auto;
  }
  .cs-tabs--vertical .cs-tabs__list { flex-direction: column; border-bottom: 0; border-right: 1px solid var(--cs-border); }
  .cs-tabs__tab {
    padding: calc(0.5rem * var(--cs-density)) 0.875rem;
    margin-bottom: -1px;
    font: inherit;
    font-size: 0.875rem;
    font-weight: 500;
    color: var(--cs-muted-fg);
    white-space: nowrap;
    background: none;
    border: 0;
    border-bottom: 2px solid transparent;
    cursor: pointer;
  }
  .cs-tabs--vertical .cs-tabs__tab { margin: 0 -1px 0 0; border-bottom: 0; border-right: 2px solid transparent; text-align: left; }
  .cs-tabs__tab:hover { color: var(--cs-fg); }
  .cs-tabs__tab[aria-selected='true'] { color: var(--cs-fg); border-color: var(--cs-primary); }
  .cs-tabs__tab:focus-visible { outline: 2px solid var(--cs-ring); outline-offset: -2px; }
  .cs-tabs__tab:disabled { opacity: 0.5; cursor: not-allowed; }
  .cs-tabs__panel { padding-top: 1rem; font-size: 0.875rem; }
  .cs-tabs__panel:focus-visible { outline: 2px solid var(--cs-ring); outline-offset: 2px; }
  .cs-tabs--vertical .cs-tabs__panel { padding-top: 0; flex: 1; }
}
</style>
