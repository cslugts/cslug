<script setup lang="ts">
import {
  Button,
  Checkbox,
  Field,
  FieldGroup,
  Form,
  Input,
  MoneyInput,
  RadioGroup,
  Select,
  Switch,
  Textarea,
} from '@cslug/vue-components'
</script>

<template>
  <main>
    <Form action="/register">
      <FieldGroup>
        <Field name="name" label="Name" required><Input autocomplete="name" /></Field>
        <Field name="email" label="Email" hint="We never share it."><Input type="email" /></Field>
      </FieldGroup>
      <Field name="bio" label="Bio"><Textarea /></Field>
      <Field name="plan" label="Plan"><Select placeholder="Choose" :options="[{ value: 'free', label: 'Free' }, { value: 'pro', label: 'Pro' }]" /></Field>
      <Field name="size" label="Team size"><RadioGroup :options="[{ value: 'small', label: 'Small' }, { value: 'big', label: 'Big' }]" /></Field>
      <Field name="budget" label="Budget"><MoneyInput currency="EUR" /></Field>
      <Field name="terms"><Checkbox label="I accept the terms" /></Field>
      <Field name="news"><Switch label="Send me news" /></Field>
      <Button type="submit">Create my account</Button>
    </Form>
  </main>
</template>
