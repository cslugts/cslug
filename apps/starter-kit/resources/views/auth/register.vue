<script setup lang="ts">
import { useT, route } from '@cslug/vue'
import { AuthLayout, Button, Field, Form, Input } from '@cslug/vue-components'
import Layout from '../layouts/default.vue'

const { t } = useT()
</script>

<template>
  <Layout :title="t('auth.register')">
    <AuthLayout :title="t('auth.register')">
      <template #brand>{{ t('app.name') }}</template>
      <!-- a plain form: after a failed post, the fields show the old input and the errors -->
      <Form :action="route('register.store')">
        <Field name="name" :label="t('auth.name')"><Input required /></Field>
        <Field name="email" :label="t('auth.email')"><Input type="email" required /></Field>
        <Field name="password" :label="t('auth.password')"><Input type="password" minlength="12" required /></Field>
        <Field name="passwordConfirmation" :label="t('auth.password_confirmation')"><Input type="password" required /></Field>
        <Button type="submit">{{ t('auth.register') }}</Button>
      </Form>
      <template #footer><a :href="route('login')">{{ t('auth.login') }}</a></template>
    </AuthLayout>
  </Layout>
</template>
