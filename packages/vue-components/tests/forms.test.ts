import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import type { Application } from '@cslug/core'
import { HttpKernel, Router, redirect } from '@cslug/http'
import { session } from '@cslug/http/middleware'
import { v } from '@cslug/validation'
import { view } from '@cslug/vue'
import { defineComponent, h, reactive } from 'vue'
import { FIXTURE, render, testApp } from './support'

const ui = await import('../src')

let app: Application
beforeAll(async () => {
  app = await testApp()
})
afterAll(() => app.shutdown())

describe('forms (guide 32)', () => {
  test('a plain form: CSRF and _method; Field links its label, hint and control', async () => {
    const Page = defineComponent({
      setup: () => () =>
        h(ui.Form, { action: '/profile', method: 'put' }, () => [
          h(ui.Field, { name: 'email', label: 'Email', hint: 'Never shared', required: true }, () =>
            h(ui.Input, { type: 'email' }),
          ),
        ]),
    })
    const { html } = await render(Page)
    expect(html).toMatch(
      /^<form class="cs-form" action="\/profile" method="post"><input type="hidden" name="_token" value="[^"]*"><input type="hidden" name="_method" value="PUT">/,
    )
    const id = /<label id="(cs-field-[^"]+)-label" for="\1"/.exec(html)?.[1] as string
    expect(id).toBeString()
    expect(html).toContain('Email<span class="cs-field__required" aria-hidden="true"> *</span></label>')
    expect(html).toContain(
      `<input class="cs-input" type="email" id="${id}" name="email" aria-describedby="${id}-hint">`,
    )
    expect(html).toContain(`<p id="${id}-hint" class="cs-field__hint">Never shared</p>`)
  })

  test('after a failed post, the redirect back shows the old input and the errors, field by field', async () => {
    const Register = (await import(`${FIXTURE}/resources/views/register.vue`)).default
    const schema = v.object({
      name: v.string().min(2),
      email: v.email(),
      plan: v.enum(['free', 'pro']),
      budget: v.int().min(1000),
    })
    app.resolve(Router).load((r) => {
      r.group({ middleware: [session()] }, (r) => {
        r.get('/register', () => view(Register))
        r.post('/register', async ({ request }) => {
          await request.validate(schema)
          return redirect().to('/done')
        })
      })
    })
    const kernel = app.resolve(HttpKernel)
    kernel.compile()
    const call = (path: string, init?: RequestInit) =>
      kernel.handle(new Request(`https://example.test${path}`, init), { ip: '127.0.0.1' })
    const first = await call('/register')
    const cookie = first.headers.getSetCookie()[0]?.split(';')[0] ?? ''
    const token = /name="_token" value="([^"]+)"/.exec(await first.text())?.[1] ?? ''
    const body = new URLSearchParams({
      _token: token,
      name: 'A',
      email: 'nope',
      bio: 'Hi',
      plan: 'pro',
      size: 'big',
      budget: '50',
      terms: '1',
      news: '1',
    })
    const post = await call('/register', {
      method: 'POST',
      headers: {
        cookie,
        referer: 'https://example.test/register',
        'content-type': 'application/x-www-form-urlencoded',
      },
      body,
    })
    expect(post.status).toBe(303)
    const html = await (await call('/register', { headers: { cookie } })).text()
    const fieldOf = (name: string) => new RegExp(`id="(cs-field-[^"]+)" name="${name}"`).exec(html)?.[1] as string
    const name = fieldOf('name')
    // the old input is back, and each error is linked to its control
    expect(html).toContain(
      `<input class="cs-input" type="text" id="${name}" name="name" aria-invalid="true" aria-describedby="${name}-error" value="A" autocomplete="name">`,
    )
    expect(html).toMatch(new RegExp(`<p id="${name}-error" class="cs-field__error" aria-live="polite">[^<]+</p>`))
    expect(html).toContain('<div class="cs-field cs-field--invalid">')
    expect(html).toContain('name="email" aria-invalid="true"')
    expect(html).toContain('value="nope"')
    expect(html).toContain('<textarea class="cs-input"')
    expect(html).toMatch(/name="bio"[^>]*>Hi<\/textarea>/)
    expect(html).toContain('<option value="pro" selected>Pro</option>')
    expect(html).toMatch(/type="radio" id="[^"]+-1" name="size" value="big" checked/)
    expect(html).toMatch(/<input type="hidden" name="budget" value="50">/) // minor units, shown as 0.50
    expect(html).toContain('value="0.50"')
    expect(html).toMatch(/type="checkbox"[^>]*name="terms"[^>]*value="1" checked/)
    expect(html).toMatch(/role="switch"[^>]*name="news"[^>]*value="1" checked/)
  })

  test('with a useForm() form: values and errors come from it; a submit button is busy while it submits', async () => {
    const form = reactive({
      data: { email: 'a@b.c' },
      errors: { email: 'Already taken' },
      error: 'Server down',
      processing: true,
    })
    const Page = defineComponent({
      setup: () => () =>
        h(ui.Form, { form }, () => [
          h(ui.Field, { name: 'email', label: 'Email' }, () => h(ui.Input)),
          h(ui.Button, { type: 'submit' }, () => 'Save'),
        ]),
    })
    const { html } = await render(Page)
    // the token too: before the island hydrates, it posts like a plain form
    expect(html).toMatch(
      /^<form class="cs-form" method="post" novalidate><input type="hidden" name="_token" value="[^"]*">/,
    )
    expect(html).toContain('cs-alert--danger')
    expect(html).toContain('Server down')
    expect(html).toMatch(/name="email" aria-invalid="true" aria-describedby="cs-field-[^"]+-error" value="a@b.c"/)
    expect(html).toContain('Already taken</p>')
    expect(html).toMatch(
      /<button type="submit" class="cs-button cs-button--primary cs-button--md" disabled aria-busy="true">/,
    )
  })

  test('outside a Field, a control is a plain one (v-model, name)', async () => {
    expect((await render(ui.Input, { name: 'q', modelValue: 'cats', placeholder: 'Search' })).html).toBe(
      '<input class="cs-input" type="text" name="q" value="cats" placeholder="Search">',
    )
    expect((await render(ui.Switch, { name: 'on', modelValue: true })).html).toContain('checked')
  })
})
