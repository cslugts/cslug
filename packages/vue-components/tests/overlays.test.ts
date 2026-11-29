import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import type { Application } from '@cslug/core'
import { HttpKernel, Router, redirect } from '@cslug/http'
import { session } from '@cslug/http/middleware'
import { view } from '@cslug/vue'
import { defineComponent, h } from 'vue'
import { render, testApp } from './support'

const ui = await import('../src')

let app: Application
beforeAll(async () => {
  app = await testApp()
})
afterAll(() => app.shutdown())

const RUNTIME = '@cslug/vue-components'

describe('overlays and navigation, server markup (guide 32)', () => {
  test('Dialog: a trigger wired to a native <dialog>, labelled; the × is a method="dialog" form; asks for the script', async () => {
    const { html, state } = await render(
      ui.Dialog,
      { title: 'Invite', description: 'They get an email.', class: 'mine' },
      { trigger: () => h('button', 'Invite'), default: 'Body', footer: 'Foot' },
    )
    const id = /data-cs-dialog-open="([^"]+)"/.exec(html)?.[1] as string
    expect(id).toMatch(/^cs-dialog-/)
    expect(html).toContain(
      `<dialog class="mine cs-dialog cs-dialog--md" id="${id}" aria-labelledby="${id}-title" aria-describedby="${id}-description" data-cs-dismissible-backdrop>`,
    )
    expect(html).toContain(`<h2 id="${id}-title" class="cs-dialog__title">Invite</h2>`)
    expect(html).toContain('<form method="dialog"><button class="cs-dialog__close" aria-label="Close">')
    expect(html).toContain('<div class="cs-dialog__body">Body</div>')
    expect(html).toContain('<footer class="cs-dialog__footer">Foot</footer>')
    expect([...state.runtimes]).toEqual([RUNTIME])
  })

  test('Drawer is a dialog from a side; ConfirmDialog posts a form with the CSRF field and _method', async () => {
    expect((await render(ui.Drawer, { side: 'left', title: 'Menu' }, { default: 'x' })).html).toContain(
      'class="cs-dialog cs-dialog--md cs-dialog--left"',
    )
    const { html } = await render(ui.ConfirmDialog, {
      title: 'Delete?',
      action: '/projects/1',
      method: 'delete',
      confirm: 'Delete',
      variant: 'danger',
    })
    expect(html).toMatch(
      /<form method="post" action="\/projects\/1"><input type="hidden" name="_token" value="[^"]*"><input type="hidden" name="_method" value="DELETE"><button type="submit" class="cs-button cs-button--danger cs-button--md">Delete<\/button><\/form>/,
    )
    expect(html).toContain(
      '<form method="dialog"><button type="submit" class="cs-button cs-button--outline cs-button--md">Cancel</button></form>',
    )
  })

  test('DropdownMenu: a popover menu; items as link, form post or button; separators', async () => {
    const Menu = defineComponent({
      setup: () => () =>
        h(ui.DropdownMenu, { label: 'Actions' }, () => [
          h(ui.MenuItem, { href: '/edit', icon: 'pencil' }, () => 'Edit'),
          h(ui.MenuItem, { action: '/archive', method: 'patch' }, () => 'Archive'),
          h(ui.MenuSeparator),
          h(ui.MenuItem, { variant: 'danger' }, () => 'Delete'),
        ]),
    })
    const { html, state } = await render(Menu)
    const id = /data-cs-menu="([^"]+)"/.exec(html)?.[1] as string
    expect(html).toContain(`aria-haspopup="menu" aria-controls="${id}" aria-expanded="false"`)
    expect(html).toContain(
      `<div id="${id}" class="cs-menu" popover="auto" role="menu" aria-label="Actions" data-align="start">`,
    )
    expect(html).toMatch(
      /<a href="\/edit" class="cs-menu-item" role="menuitem" tabindex="-1"><svg[^>]*>.*<\/svg>Edit<\/a>/,
    )
    expect(html).toContain('<form method="post" action="/archive">')
    expect(html).toContain('<input type="hidden" name="_method" value="PATCH">')
    expect(html).toContain('<div class="cs-menu-separator" role="separator"></div>')
    expect(html).toContain(
      '<button type="button" class="cs-menu-item cs-menu-item--danger" role="menuitem" tabindex="-1">Delete</button>',
    )
    expect([...state.runtimes]).toEqual([RUNTIME])
  })

  test('Popover and Tooltip (CSS only, no script)', async () => {
    const pop = (await render(ui.Popover, { side: 'right' }, { trigger: 'Open', default: 'Content' })).html
    expect(pop).toMatch(
      /<div id="cs-popover-[^"]+" class="cs-popover" popover="auto" role="dialog" data-side="right" data-align="start">Content<\/div>/,
    )
    const tip = await render(ui.Tooltip, { text: 'Copied' }, { default: () => h('button', 'Copy') })
    expect(tip.html).toMatch(
      /^<span class="cs-tooltip" aria-describedby="(cs-tooltip-[^"]+)"><button>Copy<\/button><span id="\1" role="tooltip" class="cs-tooltip__text cs-tooltip__text--top">Copied<\/span><\/span>$/,
    )
    expect([...tip.state.runtimes]).toEqual([])
  })

  test('Tabs: a tab list, one panel per Tab, the first selected, ids linked; remember names the hash key', async () => {
    const Page = defineComponent({
      setup: () => () =>
        h(ui.Tabs, { remember: 'settings', label: 'Settings' }, () => [
          h(ui.Tab, { title: 'Profile' }, () => 'P'),
          h(ui.Tab, { title: 'Billing', disabled: true }, () => 'B'),
        ]),
    })
    const { html } = await render(Page)
    expect(html).toContain(
      '<div class="cs-tabs" data-cs-tabs="settings"><div class="cs-tabs__list" role="tablist" aria-label="Settings">',
    )
    const ids = [...html.matchAll(/id="(cs-tabs-[^"]+)-tab-(\d)"/g)].map((m) => m[2])
    expect(ids).toEqual(['0', '1'])
    expect(html).toMatch(
      /role="tab" id="(cs-tabs-[^"]+)-tab-0" class="cs-tabs__tab" aria-selected="true" aria-controls="\1-panel-0" tabindex="0">Profile<\/button>/,
    )
    expect(html).toMatch(
      /aria-selected="false" aria-controls="cs-tabs-[^"]+-panel-1" tabindex="-1" disabled>Billing<\/button>/,
    )
    expect(html).toMatch(
      /<div class="cs-tabs__panel" role="tabpanel" id="cs-tabs-[^"]+-panel-0" aria-labelledby="cs-tabs-[^"]+-tab-0" tabindex="0">P<\/div>/,
    )
    expect(html).toMatch(/id="cs-tabs-[^"]+-panel-1"[^>]*hidden>B<\/div>/)
  })

  test('Accordion: <details> sharing a name (one open at a time), or none with multiple', async () => {
    const make = (multiple: boolean) =>
      defineComponent({
        setup: () => () =>
          h(ui.Accordion, { multiple }, () => [
            h(ui.AccordionItem, { title: 'One', open: true }, () => 'a'),
            h(ui.AccordionItem, { title: 'Two' }, () => 'b'),
          ]),
      })
    const one = (await render(make(false))).html
    const names = [...one.matchAll(/<details class="cs-accordion__item" name="([^"]+)"/g)].map((m) => m[1])
    expect(names).toHaveLength(2)
    expect(names[0]).toBe(names[1] as string)
    expect(one).toContain(' open>')
    expect((await render(make(true))).html).not.toContain('name=')
  })

  test('Breadcrumbs and Pagination (keeps the query string)', async () => {
    const crumbs = (await render(ui.Breadcrumbs, { items: [{ label: 'Home', href: '/' }, { label: 'Orders' }] })).html
    expect(crumbs).toContain('<nav class="cs-breadcrumbs" aria-label="Breadcrumb"><ol><li><a href="/">Home</a>')
    expect(crumbs).toContain('<span aria-current="page">Orders</span>')
    const pages = (
      await render(ui.Pagination, {
        page: { data: [], meta: { page: 6, perPage: 10, total: 200, lastPage: 20 } },
        url: '/orders?status=paid&page=6',
      })
    ).html
    const links = [...pages.matchAll(/href="([^"]+)"/g)].map((m) => m[1]?.replace(/&amp;/g, '&'))
    expect(links).toEqual([
      '/orders?status=paid&page=5',
      '/orders?status=paid',
      '/orders?status=paid&page=5',
      '/orders?status=paid&page=7',
      '/orders?status=paid&page=20',
      '/orders?status=paid&page=7',
    ])
    expect(pages).toContain(
      '<span class="cs-pagination__link cs-pagination__link--current" aria-current="page">6</span>',
    )
    expect(pages.match(/…/g)).toHaveLength(2)
    expect((await render(ui.Pagination, { meta: { page: 1, lastPage: 1 } })).html).toBe('')
  })

  test('Toaster: the flash messages of a redirect, without asking for the script when there are none', async () => {
    const Page = defineComponent({ setup: () => () => h('main', [h(ui.Toaster)]) })
    app.resolve(Router).load((r) => {
      r.group({ middleware: [session()] }, (r) => {
        r.post('/save', () => redirect().to('/after').with('success', 'Saved').with('error', 'One failed'))
        r.get('/after', () => view(Page))
      })
    })
    const kernel = app.resolve(HttpKernel)
    kernel.compile()
    const call = (path: string, init?: RequestInit) =>
      kernel.handle(new Request(`https://example.test${path}`, init), { ip: '127.0.0.1' })
    const saved = await call('/save', { method: 'POST' })
    const cookie = saved.headers.get('set-cookie')?.split(';')[0] ?? ''
    const html = await (await call('/after', { headers: { cookie } })).text()
    expect(html).toContain(
      '<div class="cs-toast cs-toast--success" role="status" style="--cs-toast-duration:5000ms;" data-cs-dismissible>',
    )
    expect(html).toContain('<p class="cs-toast__message">Saved</p>')
    expect(html).toContain('class="cs-toast cs-toast--error" role="alert"')
    const empty = await render(ui.Toaster)
    expect(empty.html).toBe('<section class="cs-toaster" aria-live="polite" aria-label="Notifications"></section>')
    expect([...empty.state.runtimes]).toEqual([])
  })
})
