import type { View } from './bus.js'
import { el, svg } from './dom.js'
import { colones, decimal, getLang, num, percent, t, type Key } from './i18n.js'
import { empty, hbar, pageIntro, panel, th } from './ui.js'

type Verdict = 'approve' | 'review' | 'decline'

interface Breakdown {
  id: string
  label: string
  labelEn: string
  bin: string
  binEn: string
  points: number
  maxPoints: number
}
interface Scaling {
  basePoints: number
  baseOdds: number
  pdo: number
}
interface CreditResult {
  reference: string
  decision: Verdict
  probabilityOfDefault: number
  points: number
  monthlyPaymentCrc: number
  dti: number
  knockout: null | { reason: string; reasonEn: string }
  breakdown: Breakdown[]
  reasons: { reason: string; reasonEn: string; points: number }[]
  scaling: Scaling
}
interface Scorecard {
  scorecard: { id: string; label: string; labelEn: string; bins: { label: string; labelEn: string; points: number }[] }[]
  scaling: Scaling
  bands: { approveBelow: number; declineAbove: number }
  knockouts: { maxDti: number; blockedDelinquency: string }
}

/** Form values in display units (utilisation is a percentage). */
type Values = Record<FieldKey, string>
type FieldKey = 'age' | 'income' | 'employment' | 'monthsInJob' | 'otherDebt' | 'delinquency' | 'inquiries' | 'activeLoans' | 'utilization' | 'amount' | 'term' | 'rate'

interface Field {
  key: FieldKey
  label: Key
  options?: readonly (readonly [value: string, label: Key])[]
  min?: number
  max?: number
  step?: number
}

const FIELDS: readonly Field[] = [
  { key: 'age', label: 'fAge', min: 18, max: 80 },
  { key: 'income', label: 'fIncome', min: 1, step: 10000 },
  { key: 'employment', label: 'fEmployment', options: [['salaried', 'empSalaried'], ['self_employed', 'empSelf'], ['pensioner', 'empPensioner'], ['informal', 'empInformal']] },
  { key: 'monthsInJob', label: 'fMonthsJob', min: 0, max: 1200 },
  { key: 'otherDebt', label: 'fOtherDebt', min: 0, step: 10000 },
  { key: 'delinquency', label: 'fDelinq', options: [['none', 'delNone'], ['1_30', 'del1'], ['31_60', 'del2'], ['61_90', 'del3'], ['90_plus', 'del4']] },
  { key: 'inquiries', label: 'fInquiries', min: 0, max: 1000 },
  { key: 'activeLoans', label: 'fLoans', min: 0, max: 1000 },
  { key: 'utilization', label: 'fUtil', min: 0, max: 150 },
  { key: 'amount', label: 'fAmount', min: 1, step: 50000 },
  { key: 'term', label: 'fTerm', min: 6, max: 120 },
  { key: 'rate', label: 'fRate', min: 1, max: 60, step: 0.5 },
]

const v = (o: Record<FieldKey, string | number>): Values => Object.fromEntries(Object.entries(o).map(([k, x]) => [k, String(x)])) as Values

export const PRESETS: readonly { id: string; label: Key; values: Values }[] = [
  { id: 'solid', label: 'presetSolid', values: v({ age: 38, income: 1200000, employment: 'salaried', monthsInJob: 60, otherDebt: 50000, delinquency: 'none', inquiries: 0, activeLoans: 1, utilization: 20, amount: 3000000, term: 48, rate: 18 }) },
  { id: 'edge', label: 'presetEdge', values: v({ age: 29, income: 650000, employment: 'self_employed', monthsInJob: 18, otherDebt: 90000, delinquency: '31_60', inquiries: 2, activeLoans: 2, utilization: 65, amount: 2500000, term: 48, rate: 20 }) },
  { id: 'risk', label: 'presetRisk', values: v({ age: 22, income: 500000, employment: 'informal', monthsInJob: 4, otherDebt: 120000, delinquency: '61_90', inquiries: 5, activeLoans: 4, utilization: 95, amount: 3500000, term: 36, rate: 24 }) },
]

/** Request body for POST /v1/credit/score. */
export function toBody(x: Values): Record<string, number | string> {
  return {
    age: Number(x.age),
    monthlyIncomeCrc: Number(x.income),
    employment: x.employment,
    monthsInJob: Number(x.monthsInJob),
    otherMonthlyDebtCrc: Number(x.otherDebt),
    worstDelinquency24m: x.delinquency,
    inquiries6m: Number(x.inquiries),
    activeLoans: Number(x.activeLoans),
    cardUtilization: Number(x.utilization) / 100,
    amountCrc: Number(x.amount),
    termMonths: Number(x.term),
    annualRatePct: Number(x.rate),
  }
}

// ------------------------------------------------------------------ state

const root = el('div', { class: 'stack-v' })
const values: Values = { ...(PRESETS[0] as (typeof PRESETS)[number]).values }
let card: Scorecard | null | 'error' = null
let loadingCard = false
let last: { body: ReturnType<typeof toBody>; res: CreditResult } | null = null
let busy = false
let errorMsg = ''
let seq = 0
let debounce = 0

let resultBody: HTMLElement = el('div')
let stepsBody: HTMLElement = el('div')
let scorecardBody: HTMLElement = el('div')
let submitBtn = el('button', { type: 'submit' })

const verdictKey: Record<Verdict, Key> = { approve: 'dApprove', review: 'dReview', decline: 'dDecline' }
const zone: Record<Verdict, string> = { approve: 'approve', review: 'review', decline: 'block' }

// ------------------------------------------------------------------ math markup

/** Tiny markup for formulas: `x_{i}` becomes a subscript, `e^{-n}` a superscript. */
function math(src: string): Node[] {
  return src.split(/(_\{[^}]*\}|\^\{[^}]*\})/).filter((p) => p !== '').map((part) => {
    if (part.startsWith('_{')) return el('sub', {}, part.slice(2, -1))
    if (part.startsWith('^{')) return el('sup', {}, part.slice(2, -1))
    return document.createTextNode(part)
  })
}
const line = (src: string, cls = ''): HTMLElement => el('div', { class: `math-line ${cls}`.trim() }, ...math(src))

// ------------------------------------------------------------------ data

async function loadCard(): Promise<void> {
  if (card !== null && card !== 'error') return
  if (loadingCard) return
  loadingCard = true
  try {
    const res = await fetch('/v1/credit/scorecard')
    if (!res.ok) throw new Error(String(res.status))
    card = (await res.json()) as Scorecard
  } catch {
    card = 'error'
  }
  loadingCard = false
  renderScorecard()
  renderResult()
  renderSteps()
}

async function calculate(): Promise<void> {
  window.clearTimeout(debounce)
  await loadCard()
  const mine = ++seq
  busy = true
  errorMsg = ''
  syncButton()
  const body = toBody(values)
  try {
    const res = await fetch('/v1/credit/score', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    if (mine !== seq) return
    if (res.ok) {
      last = { body, res: (await res.json()) as CreditResult }
    } else {
      const j = (await res.json().catch(() => ({}))) as { issues?: { path: string; message: string }[] }
      errorMsg = `${t('creditError')}${j.issues?.length ? ` ${j.issues.map((i) => `${i.path}: ${i.message}`).join('; ')}` : ''}`
    }
  } catch {
    if (mine !== seq) return
    errorMsg = t('creditNetError')
  }
  busy = false
  syncButton()
  renderResult()
  renderSteps()
  renderScorecard()
}

function queueCalculate(): void {
  window.clearTimeout(debounce)
  if (last === null && !errorMsg) return
  debounce = window.setTimeout(() => void calculate(), 300)
}

function syncButton(): void {
  submitBtn.textContent = busy ? t('calculating') : t('calculate')
  submitBtn.toggleAttribute('disabled', busy)
}

// ------------------------------------------------------------------ gauge

const GAUGE_MAX = 0.3
function gauge(pd: number, bands: Scorecard['bands']): SVGElement {
  const cx = 100
  const cy = 100
  const r = 80
  const ang = (p: number) => Math.PI * (1 - Math.min(p, GAUGE_MAX) / GAUGE_MAX)
  const pt = (p: number, rad: number) => [cx + rad * Math.cos(ang(p)), cy - rad * Math.sin(ang(p))] as const
  const arc = (a: number, b: number) => {
    const [x1, y1] = pt(a, r)
    const [x2, y2] = pt(b, r)
    return `M${x1.toFixed(2)} ${y1.toFixed(2)} A${r} ${r} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`
  }
  const root = svg('svg', { viewBox: '-16 -8 232 136', class: 'gauge', role: 'img', 'aria-label': t('gaugeAria', { a: percent(bands.approveBelow, 0), b: percent(bands.declineAbove, 0) }) })
  root.append(
    svg('path', { d: arc(0, bands.approveBelow), class: 'gauge-seg gauge-approve' }),
    svg('path', { d: arc(bands.approveBelow, bands.declineAbove), class: 'gauge-seg gauge-review' }),
    svg('path', { d: arc(bands.declineAbove, GAUGE_MAX), class: 'gauge-seg gauge-block' }),
  )
  for (const b of [bands.approveBelow, bands.declineAbove]) {
    const [x1, y1] = pt(b, r - 11)
    const [x2, y2] = pt(b, r + 9)
    const [lx, ly] = pt(b, r + 19)
    root.append(svg('line', { x1, y1, x2, y2, class: 'gauge-tick' }), svg('text', { x: lx, y: ly + 3, class: 'gauge-label', 'text-anchor': 'middle' }, percent(b, 0)))
  }
  const [nx, ny] = pt(pd, r - 6)
  root.append(
    svg('line', { x1: cx, y1: cy, x2: nx, y2: ny, class: 'gauge-needle' }),
    svg('circle', { cx, cy, r: 5, class: 'gauge-hub' }),
    svg('text', { x: cx - r, y: cy + 16, class: 'gauge-label', 'text-anchor': 'middle' }, '0'),
    svg('text', { x: cx + r, y: cy + 16, class: 'gauge-label', 'text-anchor': 'middle' }, `${percent(GAUGE_MAX, 0)}+`),
  )
  return root
}

// ------------------------------------------------------------------ result card

const lbl = (b: { label: string; labelEn: string }): string => (getLang() === 'es' ? b.label : b.labelEn)
const binLbl = (b: Breakdown): string => (getLang() === 'es' ? b.bin : b.binEn)

function stat(label: string, value: string, big = false): HTMLElement {
  return el('div', { class: `cstat${big ? ' cstat-big' : ''}` }, el('span', { class: 'cstat-label' }, label), el('span', { class: 'cstat-value mono' }, value))
}

function renderResult(): void {
  const nodes: Node[] = []
  if (errorMsg) nodes.push(el('p', { class: 'hint warn', role: 'alert' }, errorMsg))
  if (last === null) {
    nodes.push(empty(t('creditEmpty')))
    resultBody.replaceChildren(...nodes)
    return
  }
  const r = last.res
  const bands = card !== null && card !== 'error' ? card.bands : null
  const kind = zone[r.decision]
  nodes.push(
    el(
      'div',
      { class: 'result-top' },
      el('div', { class: 'result-decision' }, el('span', { class: `badge badge-${kind}` }, el('span', { class: 'badge-dot', 'aria-hidden': 'true' }), t(verdictKey[r.decision])), el('span', { class: 'panel-note mono' }, `${t('reference')} ${r.reference}`)),
      el('div', { class: `cstat cstat-hero score-${kind}` }, el('span', { class: 'cstat-label' }, t('rProb')), el('span', { class: 'value mono' }, percent(r.probabilityOfDefault, 2))),
    ),
  )
  if (r.knockout) nodes.push(el('div', { class: 'banner banner-bad', role: 'alert' }, el('strong', {}, `${t('knockoutTitle')}: `), getLang() === 'es' ? r.knockout.reason : r.knockout.reasonEn))
  if (bands) nodes.push(el('div', { class: 'gauge-wrap' }, gauge(r.probabilityOfDefault, bands)))
  nodes.push(el('div', { class: 'cstats' }, stat(t('rPoints'), num(r.points)), stat(t('rPayment'), colones(r.monthlyPaymentCrc)), stat(t('rDti'), percent(r.dti, 1))))

  const rows = r.breakdown.map((b) =>
    el(
      'tr',
      { class: 'row-static' },
      el('td', {}, lbl(b)),
      el('td', { class: 'c-bin' }, binLbl(b)),
      el('td', { class: 'num-r mono' }, num(b.points)),
      el('td', {}, hbar(b.maxPoints > 0 ? b.points / b.maxPoints : 0, 'hbar-wide')),
    ),
  )
  nodes.push(
    el('h3', { class: 'sub-h' }, t('bdTitle')),
    el(
      'div',
      { class: 'table-wrap table-wrap-flat' },
      el('table', { class: 'table' }, el('thead', {}, el('tr', {}, th(t('colCharacteristic')), th(t('colBin'), 'c-bin'), th(t('colPoints'), 'num-r'), th('', 'c-bar'))), el('tbody', {}, ...rows)),
    ),
    el('h3', { class: 'sub-h' }, t('whyTitle')),
    r.reasons.length === 0
      ? el('p', { class: 'muted' }, t('whyNone'))
      : el('ul', { class: 'why' }, ...r.reasons.map((x) => el('li', {}, el('span', {}, getLang() === 'es' ? x.reason : x.reasonEn), el('span', { class: 'mono muted' }, `+${num(x.points)}`)))),
  )
  resultBody.replaceChildren(...nodes)
}

// ------------------------------------------------------------------ step by step

function step(title: string, ...lines: Node[]): HTMLElement {
  return el('section', { class: 'step' }, el('h3', {}, title), el('div', { class: 'math' }, ...lines))
}

const fnum = (n: number, d = 4): string => decimal(n, d)

function renderSteps(): void {
  if (last === null || card === null || card === 'error') {
    stepsBody.replaceChildren(empty(t('stepsEmpty')))
    return
  }
  const { body, res: r } = last
  const bands = card.bands
  const P = Number(body['amountCrc'])
  const rate = Number(body['annualRatePct']) / 12 / 100
  const n = Number(body['termMonths'])
  const other = Number(body['otherMonthlyDebtCrc'])
  const income = Number(body['monthlyIncomeCrc'])
  const growth = Math.pow(1 + rate, -n)
  const sc = r.scaling
  const lnBase = Math.log(sc.baseOdds)
  const delta = ((r.points - sc.basePoints) * Math.LN2) / sc.pdo
  const lnOdds = lnBase + delta
  const odds = Math.exp(lnOdds)
  const pdText = percent(r.probabilityOfDefault, 2)
  const es = getLang() === 'es'
  const [pay, pts, others, inc] = es ? ['cuota', 'puntos', 'otras deudas', 'ingreso'] : ['payment', 'points', 'other debts', 'income']

  const s1 = step(
    t('step1'),
    line(`${pay} = P·r / (1 − (1 + r)^{−n})`),
    line(`${t('where')} P = ${colones(P)},  r = ${decimal(Number(body['annualRatePct']), 2)} / 12 / 100 = ${fnum(rate, 5)},  n = ${n}`, 'math-dim'),
    line(`${pay} = ${num(P)} · ${fnum(rate, 5)} / (1 − (1 + ${fnum(rate, 5)})^{−${n}}) = ${num(P * rate)} / (1 − ${fnum(growth)})`),
    line(`${pay} ≈ ${colones(r.monthlyPaymentCrc)}`, 'math-result'),
  )
  const s2 = step(
    t('step2'),
    line(`DTI = (${pay} + ${others}) / ${inc}`),
    line(`DTI = (${num(r.monthlyPaymentCrc)} + ${num(other)}) / ${num(income)} = ${num(r.monthlyPaymentCrc + other)} / ${num(income)}`),
    line(`DTI ≈ ${percent(r.dti, 2)}`, 'math-result'),
  )
  const pointRows = r.breakdown.map((b) =>
    el('div', { class: 'math-row' }, el('span', {}, lbl(b)), el('span', { class: 'math-dim' }, '→ ' + binLbl(b)), el('span', { class: 'num-r' }, `${num(b.points)} pts`)),
  )
  const s3 = step(t('step3'), ...pointRows, line(`Σ = ${r.breakdown.map((b) => num(b.points)).join(' + ')}`, 'math-dim math-wrap'), line(`Σ = ${num(r.points)} pts`, 'math-result'))
  const s4 = step(
    t('step4'),
    line(`ln(odds) = ln(odds_{base}) + (${pts} − ${pts}_{base}) · ln 2 / PDO`),
    line(`${t('where')} odds_{base} = ${fnum(sc.baseOdds, 5)},  ${pts}_{base} = ${sc.basePoints},  PDO = ${sc.pdo}`, 'math-dim'),
    line(`ln(odds) = ln(${fnum(sc.baseOdds, 5)}) + (${num(r.points)} − ${sc.basePoints}) · ${fnum(Math.LN2)} / ${sc.pdo}`),
    line(`ln(odds) = ${fnum(lnBase)} ${delta < 0 ? '−' : '+'} ${fnum(Math.abs(delta))} = ${fnum(lnOdds)}`, 'math-result'),
  )
  const s5 = step(
    t('step5'),
    line('odds = e^{ln(odds)},   PD = odds / (1 + odds)'),
    line(`odds = e^{${fnum(lnOdds)}} = ${fnum(odds, 5)}`),
    line(`PD = ${fnum(odds, 5)} / (1 + ${fnum(odds, 5)}) = ${fnum(odds / (1 + odds), 5)}`),
    line(`PD ≈ ${pdText}`, 'math-result'),
  )
  const a = percent(bands.approveBelow, 0)
  const b = percent(bands.declineAbove, 0)
  const pdv = r.probabilityOfDefault
  const bandLine = (text: string, on: boolean): HTMLElement => line(`${on ? '▶ ' : '   '}${text}`, on ? 'math-on' : 'math-dim')
  const s6 = step(
    t('step6'),
    line(`PD = ${pdText}   vs   ${a} / ${b}`),
    bandLine(t('stepBandApprove', { a }), !r.knockout && pdv < bands.approveBelow),
    bandLine(t('stepBandReview', { a, b }), !r.knockout && pdv >= bands.approveBelow && pdv <= bands.declineAbove),
    bandLine(t('stepBandDecline', { b }), !r.knockout && pdv > bands.declineAbove),
    ...(r.knockout ? [line(t('stepKnockout'), 'math-on')] : []),
    line(`${t('stepResult')}: ${t(verdictKey[r.decision])}`, 'math-result'),
  )
  stepsBody.replaceChildren(el('div', { class: 'steps' }, s1, s2, s3, s4, s5, s6))
}

// ------------------------------------------------------------------ scorecard table

function renderScorecard(): void {
  if (card === null) {
    scorecardBody.replaceChildren(empty(t('loading')))
    return
  }
  if (card === 'error') {
    scorecardBody.replaceChildren(empty(t('scorecardFailed')))
    return
  }
  const used = new Map((last?.res.breakdown ?? []).map((b) => [b.id, b.bin]))
  const rows: HTMLElement[] = []
  for (const c of card.scorecard) {
    c.bins.forEach((bin, i) => {
      const on = used.get(c.id) === bin.label
      rows.push(
        el(
          'tr',
          { class: `row-static${on ? ' row-used' : ''}` },
          el('td', {}, i === 0 ? el('strong', {}, lbl(c)) : null),
          el('td', {}, lbl(bin)),
          el('td', { class: 'num-r mono' }, num(bin.points)),
        ),
      )
    })
  }
  scorecardBody.replaceChildren(
    el('div', { class: 'table-wrap table-wrap-flat' }, el('table', { class: 'table table-grouped' }, el('thead', {}, el('tr', {}, th(t('colCharacteristic')), th(t('colBin')), th(t('colPoints'), 'num-r'))), el('tbody', {}, ...rows))),
  )
}

// ------------------------------------------------------------------ build

function applyValues(next: Values): void {
  Object.assign(values, next)
  for (const f of FIELDS) {
    const input = root.querySelector<HTMLInputElement | HTMLSelectElement>(`[data-field="${f.key}"]`)
    if (input) input.value = values[f.key]
  }
}

function buildForm(): HTMLElement {
  const fields = FIELDS.map((f) => {
    const id = `cf-${f.key}`
    let control: HTMLElement
    if (f.options) {
      control = el('select', { id, class: 'input', 'data-field': f.key }, ...f.options.map(([val, key]) => el('option', { value: val }, t(key))))
    } else {
      control = el('input', { id, class: 'input', type: 'number', inputmode: 'decimal', 'data-field': f.key, min: f.min, max: f.max, step: f.step ?? 1, required: true })
    }
    ;(control as HTMLInputElement).value = values[f.key]
    const handler = () => {
      values[f.key] = (control as HTMLInputElement).value
      queueCalculate()
    }
    control.addEventListener('input', handler)
    control.addEventListener('change', handler)
    return el('div', { class: 'field' }, el('label', { for: id }, t(f.label)), control)
  })
  const presets = el(
    'div',
    { class: 'preset-row', role: 'group', 'aria-label': t('presets') },
    ...PRESETS.map((p) => {
      const b = el('button', { type: 'button', class: 'btn btn-secondary btn-sm' }, t(p.label))
      b.addEventListener('click', () => {
        applyValues(p.values)
        void calculate()
      })
      return b
    }),
  )
  submitBtn = el('button', { type: 'submit', class: 'btn btn-primary' }, t('calculate'))
  const form = el('form', { class: 'credit-form', novalidate: false }, presets, el('div', { class: 'form-grid' }, ...fields), el('div', { class: 'form-actions' }, submitBtn))
  form.addEventListener('submit', (e) => {
    e.preventDefault()
    if (form.reportValidity()) void calculate()
  })
  return form
}

function build(): void {
  const formPanel = panel(t('applicant'), undefined, 'span-5')
  formPanel.body.append(buildForm())
  const resultPanel = panel(t('resultTitle'), undefined, 'span-7')
  resultBody = resultPanel.body
  const stepsPanel = panel(t('stepsTitle'), t('stepsNote'), 'span-12')
  stepsBody = stepsPanel.body
  const theory = panel(t('theoryTitle'), undefined, 'span-12')
  const es = getLang() === 'es'
  theory.body.append(
    el(
      'div',
      { class: 'theory' },
      el('p', {}, t('theory1')),
      el('div', { class: 'math' }, line('PD = 1 / (1 + e^{−(β_{0} + Σ β_{i}·x_{i})})')),
      el('p', {}, t('theory2')),
      el('div', { class: 'math' }, line(`${es ? 'puntos' : 'points'}_{i} = (WOE_{i} · β_{i} + β_{0} / n) · Factor`), line(`WOE_{i} = ln(${es ? '%buenos / %malos' : '%good / %bad'}),   Factor = PDO / ln 2`)),
      el('p', {}, t('theory3')),
      el('p', { class: 'callout-inline' }, t('theory4')),
    ),
  )
  const scPanel = panel(t('scorecardTitle'), t('scorecardNote'), 'span-12')
  scorecardBody = scPanel.body
  root.replaceChildren(pageIntro(t('creditIntro')), el('div', { class: 'view-grid' }, formPanel.root, resultPanel.root, stepsPanel.root, theory.root, scPanel.root))
  syncButton()
  renderResult()
  renderSteps()
  renderScorecard()
}

function update(): void {
  if (card === null) void loadCard()
}

export const credit: View = { id: 'credit', root, build, update }
