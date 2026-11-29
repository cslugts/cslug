<script lang="ts">
import { defineComponent } from 'vue'

/** One tab of `Tabs`: its `title` is the tab, its content the panel. */
export default defineComponent({
  name: 'Tab',
  props: { title: { type: String, required: true }, disabled: Boolean },
  setup(_props, { slots }) {
    return () => slots.default?.()
  },
})
</script>
