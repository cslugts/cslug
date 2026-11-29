<script setup lang="ts">
import { useT, route } from '@cslug/vue'
import { AuthLayout, Button, Field, Form, Input } from '@cslug/vue-components'
import Layout from '../layouts/default.vue'

const { t } = useT()
</script>

<template>
  <Layout :title="t('auth.login')">
    <AuthLayout :title="t('auth.login')">
      <template #brand>{{ t('app.name') }}</template>
      <Form :action="route('login.store')">
        <Field name="email" :label="t('auth.email')"><Input type="email" required autofocus /></Field>
        <Field name="password" :label="t('auth.password')"><Input type="password" required /></Field>
        <Button type="submit">{{ t('auth.login') }}</Button>
      </Form>
      <template #footer>{{ t('auth.no_account') }} <a :href="route('register')">{{ t('auth.register') }}</a></template>
    </AuthLayout>
  </Layout>
</template>
