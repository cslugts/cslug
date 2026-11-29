import { describe, expect, test } from 'bun:test'
import { cx, icons, initials, variants } from '../src/lib'
import { copySource, lineDiff, themeCss, withDependencies } from '../src/provider'

describe('helpers', () => {
  test('variants: base, chosen values, defaults, an extra class; unknown values add nothing', () => {
    const pill = variants(
      'pill',
      { tone: { calm: 'pill-calm', loud: 'pill-loud' }, size: { sm: 'pill-sm' } },
      {
        tone: 'calm',
      },
    )
    expect(pill()).toBe('pill pill-calm')
    expect(pill({ tone: 'loud', size: 'sm', class: 'mine' })).toBe('pill pill-loud pill-sm mine')
    expect(pill({ tone: null })).toBe('pill pill-calm')
  })

  test('cx and initials', () => {
    expect(cx('a', false, null, 'b', undefined, '')).toBe('a b')
    expect([initials('Ada Lovelace'), initials('grace'), initials('  Jean  Paul  Sartre '), initials('')]).toEqual([
      'AL',
      'G',
      'JS',
      '?',
    ])
  })

  test('icons: inner SVG of Lucide icons, shapes only', () => {
    expect(Object.keys(icons).length).toBeGreaterThanOrEqual(60)
    for (const [name, svg] of Object.entries(icons)) {
      expect(svg, name).toMatch(/^(<(path|circle|rect|line|polyline|polygon|ellipse) [^<>]*\/>)+$/)
      expect(svg, name).not.toMatch(/on\w+=|<script|href/i)
    }
  })
})

describe('registry and commands helpers', () => {
  test('withDependencies: each once, dependencies first; unknown names are an error', () => {
    expect(withDependencies(['alert', 'button', 'theme-toggle'])).toEqual([
      'icon',
      'alert',
      'spinner',
      'button',
      'theme-toggle',
    ])
    expect(() => withDependencies(['nope'])).toThrow('Unknown component "nope"')
  })

  test('copySource: helpers are imported from the package in a copy', () => {
    const source = copySource('button.vue')
    expect(source).toContain("import { variants } from '@cslug/vue-components'")
    expect(source).toContain("import Spinner from './spinner.vue'")
    expect(source).not.toContain('../lib')
  })

  test('lineDiff: - yours, + the package, with context; nothing when equal', () => {
    expect(lineDiff('a\nb\nc', 'a\nb\nc')).toEqual([])
    expect(lineDiff('1\n2\n3\n4\n5\n6\n7\n8', '1\n2\n3\n4\nfive\n6\n7\n8')).toEqual([
      '  3',
      '  4',
      '- 5',
      '+ five',
      '  6',
      '  7',
    ])
  })

  test('themeCss: the preset tokens, light, dark and the system dark mode, in the tokens layer', () => {
    const css = themeCss('blue')
    expect(css).toContain('@layer cslug.tokens')
    expect(css).toMatch(/:root \{\n {4}--cs-primary: oklch\(0\.55 0\.2 262\);/)
    expect(css).toContain(":root[data-theme='dark']")
    expect(css).toContain('@media (prefers-color-scheme: dark)')
    expect(themeCss('neutral')).toContain('/* the defaults */')
    expect(() => themeCss('nope')).toThrow('Unknown theme')
  })
})
