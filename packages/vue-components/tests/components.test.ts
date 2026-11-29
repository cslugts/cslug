import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import type { Application } from '@cslug/core'
import { h } from 'vue'
import { render, testApp } from './support'

// components load after the .vue loader is registered (support.ts): a static import would run first
const {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  Icon,
  Kbd,
  Separator,
  Skeleton,
  Spinner,
  ThemeScript,
  ThemeToggle,
  VisuallyHidden,
} = await import('../src')

let app: Application
beforeAll(async () => {
  app = await testApp()
})
afterAll(() => app.shutdown())

const RUNTIME = '@cslug/vue-components'

describe('base components, rendered on the server (guide 32)', () => {
  test('Button: a button by default, a link with href; variants and sizes as classes; loading disables it', async () => {
    expect((await render(Button, {}, { default: 'Save' })).html).toBe(
      '<button type="button" class="cs-button cs-button--primary cs-button--md">Save</button>',
    )
    expect((await render(Button, { variant: 'ghost', size: 'sm', href: '/settings' }, { default: 'Go' })).html).toBe(
      '<a href="/settings" class="cs-button cs-button--ghost cs-button--sm">Go</a>',
    )
    const busy = (await render(Button, { type: 'submit', loading: true }, { default: 'Send' })).html
    expect(busy).toMatch(
      /^<button type="submit" class="cs-button cs-button--primary cs-button--md" disabled aria-busy="true">/,
    )
    expect(busy).toContain('class="cs-spinner"')
    expect(busy).toContain('aria-hidden="true"') // the spinner is not read out: the button is busy
    // an extra class and attributes fall through
    expect((await render(Button, { class: 'wide', 'data-x': '1' }, { default: 'A' })).html).toContain(
      'class="cs-button cs-button--primary cs-button--md wide" data-x="1"',
    )
  })

  test('the CSS of the components used goes into the page, in the components layer; no script for static ones', async () => {
    const { page, state } = await render(Button, {}, { default: 'Save' })
    expect(page).toMatch(/<style data-cslug>[\s\S]*@layer cslug\.components[\s\S]*\.cs-button\s*\{/)
    expect(page).not.toContain('.cs-card')
    expect([...state.runtimes]).toEqual([])
  })

  test('Badge, Kbd, Skeleton, Separator, VisuallyHidden', async () => {
    expect((await render(Badge, { variant: 'success' }, { default: 'Paid' })).html).toBe(
      '<span class="cs-badge cs-badge--success">Paid</span>',
    )
    expect((await render(Kbd, {}, { default: '⌘K' })).html).toBe('<kbd class="cs-kbd">⌘K</kbd>')
    expect((await render(Skeleton, { class: 'h-4' })).html).toBe(
      '<div class="cs-skeleton h-4" aria-hidden="true"></div>',
    )
    expect((await render(Separator)).html).toBe('<div class="cs-separator cs-separator--horizontal" role="none"></div>')
    expect((await render(Separator, { orientation: 'vertical', decorative: false })).html).toBe(
      '<div class="cs-separator cs-separator--vertical" role="separator" aria-orientation="vertical"></div>',
    )
    expect((await render(VisuallyHidden, {}, { default: 'Close' })).html).toBe('<span class="cs-sr-only">Close</span>')
  })

  test('Icon: decorative by default, an image with a label; Spinner has a status for screen readers', async () => {
    const icon = (await render(Icon, { name: 'settings' })).html
    expect(icon).toMatch(
      /^<svg class="cs-icon" xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="1em" height="1em" viewBox="0 0 24 24"/,
    )
    expect(icon).toContain('aria-hidden="true"')
    expect(icon).toMatch(/<path d="[^"]+"\/?>/)
    const labelled = (await render(Icon, { name: 'trash-2', label: 'Delete', size: 20 })).html
    expect(labelled).toContain('role="img" aria-label="Delete"')
    expect(labelled).toContain('width="20"')
    const spinner = (await render(Spinner)).html
    expect(spinner).toContain('role="status"')
    expect(spinner).toContain('<span class="cs-sr-only">Loading</span>')
  })

  test('Card: title, description, actions, body and footer; empty parts are left out', async () => {
    const { html } = await render(
      Card,
      { title: 'Welcome', description: 'Your first project' },
      { default: 'Nothing yet.', footer: () => h('a', { href: '/new' }, 'New'), actions: 'x' },
    )
    expect(html).toContain('<h3 class="cs-card__title">Welcome</h3>')
    expect(html).toContain('<p class="cs-card__description">Your first project</p>')
    expect(html).toContain('<div class="cs-card__actions">x</div>')
    expect(html).toContain('<div class="cs-card__body">Nothing yet.</div>')
    expect(html).toContain('<footer class="cs-card__footer"><a href="/new">New</a></footer>')
    const bare = (await render(Card, {}, { default: 'Only a body' })).html
    expect(bare).toBe('<section class="cs-card"><div class="cs-card__body">Only a body</div></section>')
  })

  test('Alert: role by severity, an icon; dismissible asks for the component script (and only then)', async () => {
    const info = await render(Alert, { title: 'Heads up' }, { default: 'Read this.' })
    expect(info.html).toMatch(/^<div class="cs-alert cs-alert--info" role="status">/)
    expect(info.html).toContain('<p class="cs-alert__title">Heads up</p>')
    expect([...info.state.runtimes]).toEqual([])
    const danger = await render(Alert, { variant: 'danger', dismissible: true }, { default: 'Failed.' })
    expect(danger.html).toMatch(/^<div class="cs-alert cs-alert--danger" role="alert" data-cs-dismissible>/)
    expect(danger.html).toContain('aria-label="Dismiss" data-cs-dismiss')
    expect([...danger.state.runtimes]).toEqual([RUNTIME])
  })

  test('Avatar: the picture, or initials', async () => {
    expect((await render(Avatar, { src: '/a.png', name: 'Ada Lovelace' })).html).toContain(
      '<img src="/a.png" alt="Ada Lovelace" class="cs-avatar__img" loading="lazy">',
    )
    expect((await render(Avatar, { name: 'Ada Lovelace', size: 'lg' })).html).toBe(
      '<span class="cs-avatar" style="width:3rem;height:3rem;"><span class="cs-avatar__initials" aria-label="Ada Lovelace" role="img">AL</span></span>',
    )
  })

  test('ThemeToggle asks for the script; ThemeScript applies the stored choice before paint', async () => {
    const toggle = await render(ThemeToggle)
    expect(toggle.html).toContain('data-cs-theme-toggle')
    expect(toggle.html).toContain('aria-label="Switch between light and dark"')
    expect([...toggle.state.runtimes]).toEqual([RUNTIME])
    const script = (await render(ThemeScript)).html
    expect(script).toMatch(/^<script>try\{var t=localStorage\.getItem\('cs-theme'\)/)
  })
})
