<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useId, watch } from 'vue'
import { useControl } from '../field'

type Option = { value: string | number; label: string }

/**
 * Choose one value by typing: from `options`, or from `search`, a URL answering `?q=` with `[{ value, label }]`
 * (long lists: related records). The chosen value is posted under the field's name; the text is only for finding
 * it. Reactive Vue: use it in an island (a form with `useForm()`).
 */
const props = withDefaults(
  defineProps<{
    modelValue?: string | number | null
    name?: string
    id?: string
    options?: Option[]
    search?: string
    /** The label of the current value (with `search`, the options are not known before typing). */
    selectedLabel?: string
    placeholder?: string
    /** A button to clear the choice. */
    clearable?: boolean
  }>(),
  { modelValue: undefined },
)
const emit = defineEmits<{ 'update:modelValue': [value: unknown] }>()
const { value, onBlur, attrs } = useControl(props, (v) => emit('update:modelValue', v))
const listId = `cs-combobox-${useId()}`

const labelOf = (v: unknown) =>
  props.options?.find((o) => String(o.value) === String(v))?.label ??
  (v === props.modelValue || v === value.value ? props.selectedLabel : '')
const text = ref(
  value.value === undefined || value.value === null || value.value === '' ? '' : (labelOf(value.value) ?? ''),
)
const open = ref(false)
const active = ref(0)
const remote = ref<Option[]>([])
const loading = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
let pending: AbortController | undefined

const shown = computed<Option[]>(() => {
  if (props.search) return remote.value
  const q = text.value.trim().toLowerCase()
  const all = props.options ?? []
  return q ? all.filter((o) => o.label.toLowerCase().includes(q)) : all
})

async function fetchOptions(q: string) {
  if (!props.search) return
  pending?.abort()
  pending = new AbortController()
  loading.value = true
  try {
    const url = new URL(props.search, location.href)
    url.searchParams.set('q', q)
    const res = await fetch(url, { headers: { accept: 'application/json' }, signal: pending.signal })
    remote.value = res.ok ? ((await res.json()) as Option[]) : []
  } catch {
    // aborted by a newer search, or offline: keep the list
  } finally {
    loading.value = false
  }
}

const onInput = (event: Event) => {
  text.value = (event.target as HTMLInputElement).value
  open.value = true
  active.value = 0
  clearTimeout(timer)
  if (props.search) timer = setTimeout(() => fetchOptions(text.value), 200)
}
const choose = (option: Option) => {
  value.value = option.value
  text.value = option.label
  open.value = false
}
const clear = () => {
  value.value = null
  text.value = ''
}
const onKeydown = (event: KeyboardEvent) => {
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    if (!open.value) {
      open.value = true
      if (props.search && !remote.value.length) void fetchOptions(text.value)
      return
    }
    const n = shown.value.length
    if (n) active.value = (active.value + (event.key === 'ArrowDown' ? 1 : n - 1)) % n
  } else if (event.key === 'Enter' && open.value) {
    const option = shown.value[active.value]
    if (option) {
      event.preventDefault()
      choose(option)
    }
  } else if (event.key === 'Escape') open.value = false
}
const onFocus = () => {
  if (props.search && !remote.value.length) void fetchOptions('')
}
const onBlurInput = () => {
  // a click on an option comes after the blur: close a moment later; the text goes back to the chosen label
  setTimeout(() => {
    open.value = false
    text.value =
      value.value === undefined || value.value === null || value.value === '' ? '' : labelOf(value.value) || text.value
  }, 150)
  onBlur()
}
watch(
  () => props.selectedLabel,
  (label) => {
    if (label && value.value) text.value = label
  },
)
onBeforeUnmount(() => {
  clearTimeout(timer)
  pending?.abort()
})
</script>

<template>
  <div class="cs-combobox">
    <input class="cs-input" type="text" role="combobox" autocomplete="off" :id="attrs.id" :value="text"
      :placeholder="placeholder" :aria-expanded="open" :aria-controls="listId" aria-autocomplete="list"
      :aria-activedescendant="open && shown[active] ? `${listId}-${active}` : undefined"
      :aria-invalid="attrs['aria-invalid']" :aria-describedby="attrs['aria-describedby']" :aria-busy="loading || undefined"
      @input="onInput" @keydown="onKeydown" @focus="onFocus" @blur="onBlurInput" />
    <input v-if="attrs.name" type="hidden" :name="attrs.name" :value="value ?? ''" />
    <button v-if="clearable && value !== undefined && value !== null && value !== ''" type="button" class="cs-combobox__clear"
      aria-label="Clear" @click="clear">×</button>
    <ul v-show="open && shown.length" :id="listId" class="cs-combobox__list" role="listbox">
      <li v-for="(o, i) in shown" :id="`${listId}-${i}`" :key="String(o.value)" role="option"
        :aria-selected="String(o.value) === String(value)" :data-active="i === active ? '' : undefined"
        class="cs-combobox__option" @mousedown.prevent="choose(o)">{{ o.label }}</li>
    </ul>
  </div>
</template>

<style>
@layer cslug.components {
  .cs-combobox { position: relative; }
  .cs-combobox__clear {
    position: absolute;
    top: 50%;
    right: 0.5rem;
    translate: 0 -50%;
    padding: 0 0.25rem;
    font-size: 1rem;
    color: var(--cs-muted-fg);
    background: none;
    border: 0;
    cursor: pointer;
  }
  .cs-combobox__list {
    position: absolute;
    z-index: 30;
    left: 0;
    right: 0;
    max-height: 16rem;
    padding: 0.25rem;
    margin: 0.25rem 0 0;
    overflow-y: auto;
    list-style: none;
    background: var(--cs-surface);
    border: 1px solid var(--cs-border);
    border-radius: var(--cs-radius);
    box-shadow: var(--cs-shadow-lg);
  }
  .cs-combobox__option { padding: 0.4375rem 0.625rem; font-size: 0.875rem; border-radius: calc(var(--cs-radius) - 4px); cursor: pointer; }
  .cs-combobox__option[data-active], .cs-combobox__option:hover { background: var(--cs-accent); }
  .cs-combobox__option[aria-selected='true'] { font-weight: 500; }
}
</style>
