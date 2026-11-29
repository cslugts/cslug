<script setup lang="ts">
import { useT, route } from '@cslug/vue'
import { AuthLayout, Button, Field, Form, Input } from '@cslug/vue-components'
import Layout from '../layouts/default.vue'

const { t } = useT()
</script>

<template>
  <Layout :title="t('auth.two_factor')">
    <AuthLayout :title="t('auth.two_factor')" :description="t('auth.two_factor_intro')">
      <Form :action="route('two-factor.store')">
        <Field name="code" :label="t('auth.code')" :hint="t('auth.recovery_hint')">
          <Input autocomplete="one-time-code" required autofocus />
        </Field>
        <Button type="submit">{{ t('auth.verify') }}</Button>
      </Form>
    </AuthLayout>
  </Layout>
</template>
