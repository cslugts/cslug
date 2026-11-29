<script setup lang="ts">
import { useForm } from '@cslug/vue'
import { Button, Field, Form, Input } from '@cslug/vue-components'
import { ref } from 'vue'

const form = useForm({ email: '' }, { action: '/island-register', validate: 'server', validationTimeout: 0 })
const done = ref('')
const onSuccess = (response: unknown) => {
  done.value = (response as { ok?: boolean } | null)?.ok ? 'yes' : 'no'
}
</script>

<template>
  <div class="reg" :data-done="done">
    <Form :form="form" @success="onSuccess">
      <Field name="email" label="Email"><Input type="email" class="reg-email" /></Field>
      <Button type="submit" class="reg-submit">Go</Button>
    </Form>
  </div>
</template>
