<script lang="ts">
import { useRequest } from '@cslug/vue'
import { defineComponent, h } from 'vue'

const CODE =
  "try{var t=localStorage.getItem('cs-theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}"

/** In `<head>`: applies the stored light/dark choice before the page paints (no flash); carries the CSP nonce. */
export default defineComponent({
  name: 'ThemeScript',
  setup() {
    const nonce = useRequest().nonce || undefined
    return () => h('script', { nonce, innerHTML: CODE })
  },
})
</script>
