import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import type { Application } from '@cslug/core'
import { HttpKernel, Router } from '@cslug/http'
import { view } from '@cslug/vue'
import { defineComponent, h } from 'vue'
import { render, testApp } from './support'

const ui = await import('../src')

let app: Application
beforeAll(async () => {
  app = await testApp()
})
afterAll(() => app.shutdown())

describe('layouts (guide 32)', () => {
  test('AppShell: sidebar with brand, nav and user, the restore script, the top bar; asks for the script', async () => {
    const { html, state } = await render(
      ui.AppShell,
      { title: 'Orders', label: 'Main' },
      { brand: 'Acme', nav: 'NAV', user: 'Ada', top: 'TOP', default: 'PAGE', aside: 'ASIDE' },
    )
    expect(html).toMatch(
      /^<div class="cs-shell cs-shell--left" data-cs-shell><script>try\{if\(localStorage\.getItem\('cs-sidebar'\)==='collapsed'\)/,
    )
    expect(html).toContain(
      '<div class="cs-shell__brand">Acme</div><nav class="cs-shell__nav" aria-label="Main">NAV</nav>',
    )
    expect(html).toContain('<div class="cs-shell__user">Ada</div>')
    expect(html).toContain('aria-label="Collapse the sidebar" data-cs-sidebar-toggle>')
    expect(html).toContain('aria-label="Open the menu" data-cs-sidebar-open>')
    expect(html).toContain('<h1 class="cs-shell__title">Orders</h1><div class="cs-shell__top-slot">TOP</div>')
    expect(html).toContain('<main class="cs-shell__page">PAGE</main><aside class="cs-shell__aside">ASIDE</aside>')
    expect([...state.runtimes]).toEqual(['@cslug/vue-components'])
    const bare = (await render(ui.AppShell, { sidebar: 'none' }, { default: 'x' })).html
    expect(bare).not.toContain('cs-shell__sidebar')
    expect(bare).not.toContain('<script')
  })

  test('NavItem is current for its path and below it (exact: only its path), from the request', async () => {
    const Nav = defineComponent({
      setup: () => () =>
        h('nav', [
          h(ui.NavItem, { href: '/', icon: 'home', exact: true }, () => 'Home'),
          h(ui.NavGroup, { title: 'Sales' }, () => [
            h(ui.NavItem, { href: '/orders', icon: 'receipt', badge: 3 }, () => 'Orders'),
            h(ui.NavItem, { href: '/customers' }, () => 'Customers'),
          ]),
        ]),
    })
    app.resolve(Router).load((r) => {
      r.get('/orders/:id', () => view(Nav))
    })
    const kernel = app.resolve(HttpKernel)
    kernel.compile()
    const html = await (await kernel.handle(new Request('https://example.test/orders/42'), { ip: '127.0.0.1' })).text()
    expect(html).toMatch(/<a href="\/orders" class="cs-nav-item cs-nav-item--current" aria-current="page">/)
    expect(html).toMatch(/<a href="\/" class="cs-nav-item">/)
    expect(html).toMatch(/<a href="\/customers" class="cs-nav-item">/)
    expect(html).toContain('<span class="cs-nav-item__badge cs-nav__label">3</span>')
    expect(html).toContain(
      '<div class="cs-nav-group" role="group" aria-label="Sales"><p class="cs-nav-group__title">Sales</p>',
    )
  })

  test('Grid columns per breakpoint (each inherits the one below), gaps in 0.25rem steps', async () => {
    expect(ui.columns('1 md:2 xl:4')).toEqual({
      '--cs-cols': '1',
      '--cs-cols-sm': '1',
      '--cs-cols-md': '2',
      '--cs-cols-lg': '2',
      '--cs-cols-xl': '4',
    })
    expect([ui.space(4, ''), ui.space('6', ''), ui.space('2em', ''), ui.space(undefined, '1rem')]).toEqual([
      '1rem',
      '1.5rem',
      '2em',
      '1rem',
    ])
    const grid = (await render(ui.Grid, { cols: '1 lg:3', gap: 6 }, { default: 'x' })).html
    expect(grid).toBe(
      '<div class="cs-grid" style="--cs-cols:1;--cs-cols-sm:1;--cs-cols-md:1;--cs-cols-lg:3;--cs-cols-xl:3;--cs-gap:1.5rem;">x</div>',
    )
    expect((await render(ui.Stack, { gap: 2, as: 'ul' }, { default: 'x' })).html).toBe(
      '<ul class="cs-stack" style="--cs-gap:0.5rem;align-items:stretch;">x</ul>',
    )
    expect((await render(ui.Cluster, { justify: 'space-between' }, { default: 'x' })).html).toContain(
      'justify-content:space-between;',
    )
    expect((await render(ui.Split, { side: '20rem', reverse: true }, { default: 'main', side: 'side' })).html).toBe(
      '<div class="cs-split cs-split--reverse" style="--cs-side:20rem;--cs-gap:1.5rem;"><div class="cs-split__main">main</div><div class="cs-split__side">side</div></div>',
    )
    expect((await render(ui.Container, { size: 'sm' }, { default: 'x' })).html).toBe(
      '<div class="cs-container cs-container--sm">x</div>',
    )
  })

  test('PageHeader, Section, EmptyState, AuthLayout', async () => {
    const header = (
      await render(ui.PageHeader, { title: 'Orders', description: '12 open' }, { actions: 'NEW', breadcrumbs: 'B' })
    ).html
    expect(header).toContain('<div class="cs-page-header__crumbs">B</div>')
    expect(header).toContain(
      '<h1 class="cs-page-header__title">Orders</h1><p class="cs-page-header__description">12 open</p>',
    )
    expect(header).toContain('<div class="cs-page-header__actions">NEW</div>')
    expect((await render(ui.Section, { title: 'Team' }, { default: 'x' })).html).toContain(
      '<h2 class="cs-section__title">Team</h2>',
    )
    const empty = (await render(ui.EmptyState, { title: 'No orders yet', icon: 'receipt' }, { default: 'ADD' })).html
    expect(empty).toContain('<p class="cs-empty__title">No orders yet</p>')
    expect(empty).toContain('<div class="cs-empty__action">ADD</div>')
    const auth = (
      await render(ui.AuthLayout, { title: 'Sign in' }, { brand: 'Acme', default: 'FORM', footer: 'No account?' })
    ).html
    expect(auth).toContain(
      '<div class="cs-auth__brand">Acme</div><div class="cs-auth__card"><h1 class="cs-auth__title">Sign in</h1>FORM</div>',
    )
    expect(auth).toContain('<div class="cs-auth__footer">No account?</div>')
  })
})
