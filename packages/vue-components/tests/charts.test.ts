import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import type { Application } from '@cslug/core'
import { arcPath, areaPath, band, linear, monotonePath, niceTicks, stack, toNumber } from '../src/charts/engine'
import { formatTick, formatValue } from '../src/charts/format'
import { render, testApp } from './support'

const ui = await import('../src')

describe('the chart engine', () => {
  test('niceTicks: round steps covering the data', () => {
    expect(niceTicks(0, 97, 5)).toEqual({ ticks: [0, 20, 40, 60, 80, 100], min: 0, max: 100 })
    expect(niceTicks(-3, 7, 4).ticks).toEqual([-4, -2, 0, 2, 4, 6, 8])
    expect(niceTicks(0, 0.42, 4).ticks).toEqual([0, 0.1, 0.2, 0.3, 0.4, 0.5])
    expect(niceTicks(5, 5).min).toBeLessThan(5) // a flat series still gets a range
    expect(niceTicks(Number.NaN, 1)).toEqual({ ticks: [0, 1], min: 0, max: 1 })
  })

  test('linear and band scales', () => {
    const y = linear([0, 100], [200, 0])
    expect([y(0), y(50), y(100)]).toEqual([200, 100, 0])
    const b = band(4, [0, 400], 0.2)
    expect([b.step, b.width, b.start(0), b.center(1)]).toEqual([100, 80, 10, 150])
  })

  test('monotonePath never overshoots: a rising series never goes above its last point', () => {
    const d = monotonePath([
      [0, 100],
      [10, 50],
      [20, 48],
      [30, 0],
    ])
    expect(d).toStartWith('M0 100C')
    const ys = [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => Number(m[2]))
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...ys)).toBeLessThanOrEqual(100)
    expect(
      monotonePath([
        [0, 1],
        [5, 2],
      ]),
    ).toBe('M0 1L5 2') // two points: a straight line
  })

  test('areaPath closes along the baseline; arcPath draws slices and full circles; stack', () => {
    expect(
      areaPath(
        [
          [0, 10],
          [10, 5],
        ],
        20,
      ),
    ).toBe('M0 10L10 5L10 20L0 20Z')
    expect(arcPath(50, 50, 50, 0, 0, Math.PI / 2)).toBe('M50 50L50 0A50 50 0 0 1 100 50Z')
    expect(arcPath(50, 50, 50, 30, 0, Math.PI * 2).match(/A/g)).toHaveLength(4) // two halves, outer and inner
    expect(
      stack([
        [1, 2],
        [3, 4],
      ]),
    ).toEqual([
      [
        [0, 1],
        [0, 2],
      ],
      [
        [1, 4],
        [2, 6],
      ],
    ])
    expect([toNumber(12n), toNumber('3.5'), toNumber({ amount: 900n, currency: 'EUR' }), toNumber(null)]).toEqual([
      12, 3.5, 900, 0,
    ])
  })

  test('value and tick formats', () => {
    expect(formatValue(1234.5, 'number', 'en')).toBe('1,234.5')
    expect(formatValue(0.125, 'percent', 'en')).toBe('12.5%')
    expect(formatValue(1500, 'compact', 'en')).toBe('1.5K')
    expect(formatValue(7, (v) => `${v} days`, 'en')).toBe('7 days')
    expect(formatTick(250000, 'money', 'en', 'EUR')).toBe('€2.5K') // minor units → major, compact
    expect(formatTick(12000, undefined, 'en')).toBe('12K')
  })
})

describe('charts, rendered on the server (guide 32)', () => {
  let app: Application
  beforeAll(async () => {
    app = await testApp()
  })
  afterAll(() => app.shutdown())

  const signups = [
    { day: '2027-01-01', free: 3, paid: 1 },
    { day: '2027-01-02', free: 5, paid: 2 },
    { day: '2027-01-03', free: 4, paid: 4 },
  ]

  test('LineChart: an SVG with a grid, one path and dots per series (with a title each), a legend, the data as a table', async () => {
    const { html, state } = await render(ui.LineChart, {
      data: signups,
      x: 'day',
      y: ['free', 'paid'],
      title: 'Signups',
      labels: { paid: 'Paid' },
    })
    expect(html).toMatch(
      /^<figure class="cs-chart" aria-labelledby="(cs-chart-[^"]+)-title"><figcaption id="\1-title" class="cs-chart__title">Signups<\/figcaption>/,
    )
    expect(html).toMatch(/<svg class="cs-chart__svg" viewBox="0 0 600 240" role="img" aria-label="Signups">/i)
    expect(html.match(/class="cs-chart__line"/g)).toHaveLength(2)
    expect(html.match(/<circle class="cs-chart__dot"/g)).toHaveLength(6)
    expect(html).toContain('<title>Jan 2 · Paid: 2</title>')
    expect(html).toContain('<li><span class="cs-chart__swatch" style="background:var(--cs-chart-2);"></span>Paid</li>')
    expect(html).toContain('<details class="cs-chart__data"><summary>Show data</summary>')
    expect(html).toMatch(/<tr><th scope="row">Jan 3<\/th><td>4<\/td><td>4<\/td><\/tr>/)
    expect(html).not.toContain('cs-chart__tooltip') // only when hydrated and hovered
    expect([...state.runtimes]).toEqual([])
  })

  test('AreaChart fills under the line; BarChart: grouped, stacked, horizontal; one series has no legend', async () => {
    const area = (await render(ui.AreaChart, { data: signups, x: 'day', y: 'free' })).html
    expect(area.match(/class="cs-chart__area"/g)).toHaveLength(1)
    expect(area).not.toContain('cs-chart__legend')
    const grouped = (await render(ui.BarChart, { data: signups, x: 'day', y: ['free', 'paid'] })).html
    expect(grouped.match(/<rect class="cs-chart__bar"/g)).toHaveLength(6)
    const widths = [...grouped.matchAll(/class="cs-chart__bar" x="[^"]+" y="[^"]+" width="([^"]+)"/g)].map((m) =>
      Number(m[1]),
    )
    const stackedHtml = (await render(ui.BarChart, { data: signups, x: 'day', y: ['free', 'paid'], stacked: true }))
      .html
    const stackedWidths = [...stackedHtml.matchAll(/class="cs-chart__bar" x="[^"]+" y="[^"]+" width="([^"]+)"/g)].map(
      (m) => Number(m[1]),
    )
    expect(stackedWidths[0]).toBeCloseTo((widths[0] as number) * 2, 1) // stacked bars are as wide as a group
    const horizontal = (await render(ui.BarChart, { data: signups, x: 'day', y: 'free', horizontal: true })).html
    expect(horizontal).toMatch(/<text x="90" y="[^"]+" text-anchor="end" dominant-baseline="middle">Jan 1<\/text>/)
  })

  test('money values in minor units; axis ticks compact', async () => {
    const { html } = await render(ui.BarChart, {
      data: [
        { m: 'Jan', revenue: 125000 },
        { m: 'Feb', revenue: 250000 },
      ],
      x: 'm',
      y: 'revenue',
      format: 'money',
      currency: 'EUR',
    })
    expect(html).toContain('<title>Feb · revenue: €2,500.00</title>')
    expect(html).toMatch(/>€2\.5K<\/text>/)
  })

  test('PieChart and DonutChart: slices, percentages, the total in the middle', async () => {
    const plans = [
      { plan: 'Free', n: 30 },
      { plan: 'Pro', n: 10 },
    ]
    const pie = (await render(ui.PieChart, { data: plans, label: 'plan', value: 'n' })).html
    expect(pie.match(/<path class="cs-pie__slice"/g)).toHaveLength(2)
    expect(pie).toContain('<title>Free: 30 (75%)</title>')
    expect(pie).toContain('Pro <span class="cs-pie__pct">25%</span>')
    const donut = (await render(ui.DonutChart, { data: plans, label: 'plan', value: 'n' })).html
    expect(donut).toMatch(/<text class="cs-pie__center"[^>]*>40<\/text>/)
  })

  test('Sparkline, StatCard (Money, trend), ProgressRing', async () => {
    const spark = (await render(ui.Sparkline, { values: [1, 3, 2, 5] })).html
    expect(spark).toMatch(
      /^<svg class="cs-sparkline" viewBox="0 0 100 28" width="100" height="28" aria-hidden="true"><path d="M1 /i,
    )
    const card = (
      await render(ui.StatCard, {
        label: 'MRR',
        value: { amount: 1234500n, currency: 'EUR' },
        trend: -4.2,
        spark: [3, 2, 1],
        hint: 'vs last month',
      })
    ).html
    expect(card).toContain('<p class="cs-stat__value">€12,345.00</p>')
    expect(card).toContain('class="cs-stat__trend cs-stat__trend--bad"')
    expect(card).toContain('-4.2%')
    expect(card).toContain('<span class="cs-stat__hint">vs last month</span>')
    expect(
      (await render(ui.StatCard, { label: 'Churn', value: 0.031, format: 'percent', trend: -1, invert: true })).html,
    ).toContain('cs-stat__trend--good')
    const ring = (await render(ui.ProgressRing, { value: 0.42 })).html
    expect(ring).toContain(
      'role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="42" aria-label="42%"',
    )
  })
})
