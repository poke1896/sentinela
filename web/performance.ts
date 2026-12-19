import type { View } from './bus.js'
import { scoreHistogram } from './charts.js'
import { el } from './dom.js'
import { compactCrc, decimal, getLang, num, percent, scenarioName, t } from './i18n.js'
import { S } from './state.js'
import type { Evaluation } from './types.js'
import { empty, hbar, pageIntro, panel, th } from './ui.js'

const root = el('div', { class: 'stack-v' })
let sig = ''

function build(): void {
  sig = ''
  update()
}

function update(): void {
  const next = `${getLang()}|${typeof S.evaluation === 'object' && S.evaluation !== null ? 'ok' : String(S.evaluation)}`
  if (next === sig) return
  sig = next
  if (S.evaluation === null) root.replaceChildren(empty(t('loading')))
  else if (S.evaluation === 'error') root.replaceChildren(empty(t('perfFailed')))
  else render(S.evaluation)
}

function metric(label: string, value: string, note: string): HTMLElement {
  return el('article', { class: 'kpi kpi-plain' }, el('p', { class: 'kpi-label' }, label), el('p', { class: 'kpi-value mono' }, value), el('p', { class: 'kpi-note' }, note))
}

function cell(label: string, count: number, kind: 'good' | 'bad'): HTMLElement {
  return el('div', { class: `cm-cell cm-${kind}` }, el('span', { class: 'cm-n mono' }, num(count)), el('span', { class: 'cm-l' }, label))
}

function render(ev: Evaluation): void {
  const cards = el(
    'div',
    { class: 'kpis kpis-6' },
    metric(t('mAttacks'), percent(ev.attacks.rate), t('mAttacksNote', { s: num(ev.attacks.stopped), t: num(ev.attacks.total) })),
    metric(t('mMoney'), compactCrc(ev.money.stoppedCrc), t('mMoneyNote', { p: percent(ev.money.rate) })),
    metric(t('mAlertPrecision'), percent(ev.flagged.precision), t('mAlertPrecisionNote')),
    metric(t('mBlockPrecision'), percent(ev.blocked.precision), t('mBlockPrecisionNote')),
    metric(t('mFalse'), num(ev.flagged.fp), t('mFalseNote', { p: percent(ev.flagged.falsePositiveRate, 2) })),
    metric(t('mLatency'), `${decimal(ev.latencyMicros.p50, 0)} / ${decimal(ev.latencyMicros.p99, 0)}`, t('mLatencyNote')),
  )

  const matrix = panel(t('confusionTitle'), t('confusionNote'), 'span-5')
  matrix.body.append(
    el(
      'div',
      { class: 'cm', role: 'table', 'aria-label': t('confusionTitle') },
      el('div', { class: 'cm-corner', role: 'presentation' }),
      el('div', { class: 'cm-head', role: 'columnheader' }, t('cmPredFlag')),
      el('div', { class: 'cm-head', role: 'columnheader' }, t('cmPredOk')),
      el('div', { class: 'cm-side', role: 'rowheader' }, t('cmActFraud')),
      cell(t('cmTp'), ev.flagged.tp, 'good'),
      cell(t('cmFn'), ev.flagged.fn, 'bad'),
      el('div', { class: 'cm-side', role: 'rowheader' }, t('cmActLegit')),
      cell(t('cmFp'), ev.flagged.fp, 'bad'),
      cell(t('cmTn'), ev.flagged.tn, 'good'),
    ),
  )

  const scenarios = panel(t('scenarioTitle'), undefined, 'span-7')
  const rows = Object.entries(ev.byScenario).map(([key, s]) =>
    el(
      'tr',
      { class: 'row-static' },
      el('td', {}, scenarioName(key)),
      el('td', { class: 'mono num-r' }, num(s.attacks)),
      el('td', { class: 'mono num-r' }, num(s.attacksStopped)),
      el('td', { class: 'num-r' }, el('span', { class: 'prec' }, el('span', { class: 'mono' }, percent(s.attackRate)), hbar(s.attackRate))),
    ),
  )
  scenarios.body.append(
    el(
      'div',
      { class: 'table-wrap table-wrap-flat' },
      el('table', { class: 'table' }, el('thead', {}, el('tr', {}, th(t('colScenario')), th(t('colAttacks'), 'num-r'), th(t('colStopped'), 'num-r'), th(t('colRate'), 'num-r'))), el('tbody', {}, ...rows)),
    ),
  )

  const hist = panel(t('evalHistTitle'), t('evalHistNote'), 'span-12')
  hist.body.append(
    scoreHistogram(
      ev.scoreHistogram.map((b) => [
        { cls: 'bar-legit', v: b.legit },
        { cls: 'bar-fraud', v: b.fraud },
      ]),
      ev.thresholds,
      t('evalHistAria'),
    ),
    el('ul', { class: 'legend' }, el('li', {}, el('span', { class: 'swatch bar-legit', 'aria-hidden': 'true' }), t('legitLabel')), el('li', {}, el('span', { class: 'swatch bar-fraud', 'aria-hidden': 'true' }), t('fraudLabel'))),
  )

  const honesty = el('aside', { class: 'callout' }, el('h2', {}, t('honestyTitle')), el('p', {}, t('honesty', { recall: percent(ev.flagged.recall, 0) })))

  root.replaceChildren(pageIntro(t('perfIntro', { n: num(ev.transactions), f: num(ev.frauds) })), cards, el('div', { class: 'view-grid' }, matrix.root, scenarios.root, hist.root), honesty)
}

export const perfView: View = { id: 'performance', root, build, update }
