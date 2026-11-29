/**
 * The chart engine: scales, ticks, paths, arcs and stacking, in plain functions (server and browser). The chart
 * components draw SVG from these.
 */

export type Point = [x: number, y: number]

/** Ticks at round values covering [min, max]: ~`count` of them, with the domain widened to the first and last. */
export function niceTicks(min: number, max: number, count = 5): { ticks: number[]; min: number; max: number } {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { ticks: [0, 1], min: 0, max: 1 }
  if (min === max) {
    const pad = Math.abs(min) || 1
    min -= min === 0 ? 0 : pad
    max += pad
  }
  const raw = (max - min) / Math.max(1, count)
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const norm = raw / magnitude
  const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * magnitude
  const lo = Math.floor(min / step) * step
  const hi = Math.ceil(max / step) * step
  const ticks: number[] = []
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Number(v.toPrecision(12)))
  return { ticks, min: lo, max: hi }
}

/** A linear scale: domain → range. */
export function linear(domain: [number, number], range: [number, number]): (v: number) => number {
  const [d0, d1] = domain
  const [r0, r1] = range
  const k = d1 === d0 ? 0 : (r1 - r0) / (d1 - d0)
  return (v) => r0 + (v - d0) * k
}

/** A band scale: `count` categories over the range, with `padding` (0–1) between them. */
export function band(count: number, range: [number, number], padding = 0.2) {
  const [r0, r1] = range
  const step = count ? (r1 - r0) / count : 0
  const width = step * (1 - padding)
  return {
    step,
    width,
    start: (i: number) => r0 + i * step + (step - width) / 2,
    center: (i: number) => r0 + (i + 0.5) * step,
  }
}

const f = (n: number) => Number(n.toFixed(2))

/** A polyline path: `M x y L x y …`. */
export function linePath(points: Point[]): string {
  return points.map(([x, y], i) => `${i ? 'L' : 'M'}${f(x)} ${f(y)}`).join('')
}

/**
 * A smooth path through the points that never overshoots them (monotone cubic interpolation, Fritsch–Carlson):
 * a rising series never dips between two points.
 */
export function monotonePath(points: Point[]): string {
  const n = points.length
  if (n < 3) return linePath(points)
  const dx: number[] = []
  const slope: number[] = []
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = points[i] as Point
    const [x1, y1] = points[i + 1] as Point
    dx.push(x1 - x0)
    slope.push(x1 === x0 ? 0 : (y1 - y0) / (x1 - x0))
  }
  const tangent: number[] = [slope[0] as number]
  for (let i = 1; i < n - 1; i++) {
    const a = slope[i - 1] as number
    const b = slope[i] as number
    tangent.push(
      a * b <= 0
        ? 0
        : (3 * ((dx[i - 1] as number) + (dx[i] as number))) /
            ((2 * (dx[i] as number) + (dx[i - 1] as number)) / a + ((dx[i] as number) + 2 * (dx[i - 1] as number)) / b),
    )
  }
  tangent.push(slope[n - 2] as number)
  let d = `M${f(points[0]?.[0] as number)} ${f(points[0]?.[1] as number)}`
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = points[i] as Point
    const [x1, y1] = points[i + 1] as Point
    const h = (dx[i] as number) / 3
    d += `C${f(x0 + h)} ${f(y0 + h * (tangent[i] as number))} ${f(x1 - h)} ${f(y1 - h * (tangent[i + 1] as number))} ${f(x1)} ${f(y1)}`
  }
  return d
}

/** The area under a line: the line, then back along `base` (the y of the baseline, or one per point when stacked). */
export function areaPath(points: Point[], base: number | number[], smooth = false): string {
  if (!points.length) return ''
  const top = smooth ? monotonePath(points) : linePath(points)
  const bottom = points.map(([x], i) => [x, Array.isArray(base) ? (base[i] as number) : base] as Point).reverse()
  return `${top}${linePath(bottom).replace(/^M/, 'L')}Z`
}

/** A pie or donut slice from `start` to `end` (radians, 0 at 12 o'clock, clockwise). */
export function arcPath(cx: number, cy: number, outer: number, inner: number, start: number, end: number): string {
  const sweep = end - start
  // a full circle cannot be drawn by one arc: draw two halves
  if (sweep >= Math.PI * 2 - 1e-9) {
    const mid = start + Math.PI
    return `${arcPath(cx, cy, outer, inner, start, mid)}${arcPath(cx, cy, outer, inner, mid, start + Math.PI * 2)}`
  }
  const at = (r: number, a: number): Point => [cx + r * Math.sin(a), cy - r * Math.cos(a)]
  const large = sweep > Math.PI ? 1 : 0
  const [x0, y0] = at(outer, start)
  const [x1, y1] = at(outer, end)
  if (inner <= 0) return `M${f(cx)} ${f(cy)}L${f(x0)} ${f(y0)}A${f(outer)} ${f(outer)} 0 ${large} 1 ${f(x1)} ${f(y1)}Z`
  const [x2, y2] = at(inner, end)
  const [x3, y3] = at(inner, start)
  return `M${f(x0)} ${f(y0)}A${f(outer)} ${f(outer)} 0 ${large} 1 ${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}A${f(inner)} ${f(inner)} 0 ${large} 0 ${f(x3)} ${f(y3)}Z`
}

/** Stack series point by point: for each series, the [bottom, top] of each value. */
export function stack(series: number[][]): [number, number][][] {
  const length = Math.max(0, ...series.map((s) => s.length))
  const floor = new Array<number>(length).fill(0)
  return series.map((values) =>
    Array.from({ length }, (_, i) => {
      const bottom = floor[i] as number
      const top = bottom + (values[i] ?? 0)
      floor[i] = top
      return [bottom, top] as [number, number]
    }),
  )
}

/** A number from a data value (bigint, numeric string, Money, null). */
export function toNumber(v: unknown): number {
  if (typeof v === 'number') return v
  if (typeof v === 'bigint') return Number(v)
  if (v && typeof v === 'object' && 'amount' in v) return Number((v as { amount: unknown }).amount)
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

/** Which of `count` labels to show so that about `room` fit: every `step`-th. */
export const labelStep = (count: number, room: number) => Math.max(1, Math.ceil(count / Math.max(1, room)))
