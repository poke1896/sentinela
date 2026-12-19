import { svg } from './dom.js'
import { num, t } from './i18n.js'
import { BUCKETS, BUCKET_MS, type Bucket } from './state.js'

const W = 640
const H = 220
const ML = 44
const MR = 10
const MT = 22
const MB = 26
const PW = W - ML - MR
const PH = H - MT - MB

function frame(label: string): SVGElement {
  return svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': label, preserveAspectRatio: 'xMidYMid meet' })
}

const text = (x: number, y: number, s: string, cls: string, anchor = 'middle'): SVGElement => svg('text', { x, y, class: cls, 'text-anchor': anchor }, s)

/** Small trend line for KPI cards. */
export function sparkline(values: number[], width = 112, height = 32): SVGElement {
  const root = svg('svg', { viewBox: `0 0 ${width} ${height}`, class: 'spark', 'aria-hidden': 'true', focusable: 'false', preserveAspectRatio: 'none' })
  if (values.length < 2) {
    root.append(svg('line', { x1: 0, y1: height - 2, x2: width, y2: height - 2, class: 'spark-line' }))
    return root
  }
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  const span = hi - lo || 1
  const pts = values.map((v, i) => [(i / (values.length - 1)) * width, height - 3 - ((v - lo) / span) * (height - 6)] as const)
  const line = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')
  root.append(svg('path', { d: `${line} L${width} ${height} L0 ${height} Z`, class: 'spark-area' }), svg('path', { d: line, class: 'spark-line' }))
  return root
}

const niceMax = (v: number, steps = 4): number => Math.max(steps, Math.ceil(v / steps) * steps)

/** Stacked columns of decisions per 5 s bucket (last 3 minutes). */
export function volumeChart(buckets: Bucket[], now: number): SVGElement {
  const root = frame(t('volumeAria'))
  const current = Math.floor(now / BUCKET_MS) * BUCKET_MS
  const byTime = new Map(buckets.map((b) => [b.t, b]))
  const slots = Array.from({ length: BUCKETS }, (_, i) => byTime.get(current - (BUCKETS - 1 - i) * BUCKET_MS))
  const max = niceMax(Math.max(0, ...slots.map((s) => (s ? s.approve + s.review + s.block : 0))))
  const step = PW / BUCKETS
  const bw = Math.max(2, step - 3)
  const y = (v: number) => MT + PH - (v / max) * PH

  for (let i = 0; i <= 4; i++) {
    const v = (max / 4) * i
    root.append(svg('line', { x1: ML, x2: W - MR, y1: y(v), y2: y(v), class: i === 0 ? 'axis' : 'grid' }), text(ML - 6, y(v) + 4, num(v), 'tick', 'end'))
  }
  slots.forEach((s, i) => {
    if (!s) return
    let acc = 0
    for (const [d, v] of [['approve', s.approve], ['review', s.review], ['block', s.block]] as const) {
      if (v === 0) continue
      const top = y(acc + v)
      root.append(svg('rect', { x: ML + i * step + 1.5, y: top, width: bw, height: y(acc) - top, class: `bar-${d}`, rx: 1 }))
      acc += v
    }
  })
  for (const back of [2, 1, 0]) {
    const i = BUCKETS - 1 - back * 12
    root.append(text(ML + i * step + step / 2, H - 8, back === 0 ? t('now') : `-${back} min`, 'tick', back === 0 ? 'end' : 'middle'))
  }
  return root
}

export interface HistBar {
  cls: string
  v: number
}

/** Histogram with 20 bins of 5 points, log scale, and threshold markers. */
export function scoreHistogram(bins: HistBar[][], thresholds: { review: number; block: number }, label: string): SVGElement {
  const root = frame(label)
  const max = Math.max(1, ...bins.flat().map((b) => b.v))
  const scale = (v: number) => (v <= 0 ? 0 : Math.log10(1 + v) / Math.log10(1 + max))
  const y = (v: number) => MT + PH - scale(v) * PH
  const binW = PW / 20

  root.append(svg('line', { x1: ML, x2: W - MR, y1: y(0), y2: y(0), class: 'axis' }), text(ML - 6, y(0) + 4, '0', 'tick', 'end'))
  for (let p = 1; p <= max; p *= 10) {
    root.append(svg('line', { x1: ML, x2: W - MR, y1: y(p), y2: y(p), class: 'grid' }), text(ML - 6, y(p) + 4, num(p), 'tick', 'end'))
  }
  bins.forEach((group, i) => {
    const gw = binW * 0.8
    const bw = gw / group.length
    group.forEach((b, j) => {
      if (b.v <= 0) return
      root.append(svg('rect', { x: ML + i * binW + binW * 0.1 + j * bw, y: y(b.v), width: Math.max(1, bw - (group.length > 1 ? 1 : 0)), height: y(0) - y(b.v), class: b.cls, rx: 1 }))
    })
  })
  for (const [value, name] of [[thresholds.review, t('thrReview')], [thresholds.block, t('thrBlock')]] as const) {
    const x = ML + (value / 100) * PW
    root.append(svg('line', { x1: x, x2: x, y1: MT - 6, y2: y(0), class: 'thr' }), text(x, MT - 9, `${name} ${value}`, 'thr-label'))
  }
  for (let v = 0; v <= 100; v += 20) root.append(text(ML + (v / 100) * PW, H - 8, String(v), 'tick'))
  return root
}
