import type { View } from './bus.js'
import { type HistBar, scoreHistogram, sparkline, volumeChart } from './charts.js'
import { el, icon } from './dom.js'
import { openDrawer } from './drawer.js'
import { clock, colones, compactCrc, decimal, merchantName, num, percent, ruleTitle, t } from './i18n.js'
import { S, approvalRate, median, openCases } from './state.js'
import { badge, empty, hbar, panel } from './ui.js'

interface Kpi {
  value: HTMLElement
  spark: HTMLElement
}

const root = el('div', { class: 'view-grid' })
const kpis = new Map<string, Kpi>()
let volumeBox: HTMLElement
let histBox: HTMLElement
let rulesBox: HTMLElement
let alertsBox: HTMLElement
let lastChart = 0
let alertsSig = ''

function kpiCard(key: string, label: string, note: string): HTMLElement {
  const value = el('p', { class: 'kpi-value mono' }, '—')
  const spark = el('div', { class: 'kpi-spark' })
  kpis.set(key, { value, spark })
  return el('article', { class: 'kpi' }, el('p', { class: 'kpi-label' }, label), value, el('p', { class: 'kpi-note' }, note), spark)
}

function build(): void {
  kpis.clear()
  alertsSig = ''
  const volume = panel(t('volumeTitle'), t('volumeNote'), 'span-8')
  volumeBox = volume.body
  const alerts = panel(t('alertsTitle'), t('alertsNote'), 'span-4')
  alertsBox = alerts.body
  const hist = panel(t('scoreHistTitle'), t('scoreHistNote'), 'span-8')
  histBox = hist.body
  const rules = panel(t('topRulesTitle'), t('topRulesNote'), 'span-4')
  rulesBox = rules.body
  volume.body.append(
    el(
      'ul',
      { class: 'legend' },
      ...(['approve', 'review', 'block'] as const).map((d) => el('li', {}, el('span', { class: `swatch bar-${d}`, 'aria-hidden': 'true' }), t(d))),
    ),
  )
  root.replaceChildren(
    el(
      'div',
      { class: 'kpis' },
      kpiCard('total', t('kpiProcessed'), t('kpiSession')),
      kpiCard('approval', t('kpiApproval'), t('kpiSession')),
      kpiCard('open', t('kpiOpen'), t('kpiOpenNote')),
      kpiCard('blocked', t('kpiBlocked'), t('kpiSession')),
      kpiCard('latency', t('kpiLatency'), t('kpiLatencyUnit')),
    ),
    volume.root,
    alerts.root,
    hist.root,
    rules.root,
  )
  lastChart = 0
  update(true)
}

function setKpi(key: string, text: string, series: number[]): void {
  const k = kpis.get(key)
  if (!k) return
  k.value.textContent = text
  k.spark.replaceChildren(sparkline(series))
}

function renderCharts(): void {
  const chart = volumeChart(S.buckets, Date.now())
  volumeBox.querySelector('svg')?.remove()
  volumeBox.prepend(chart)

  const bins: HistBar[][] = S.scoreHist.map((v, i) => [{ cls: i < 8 ? 'bar-approve' : i < 14 ? 'bar-review' : 'bar-block', v }])
  const thresholds = typeof S.rules === 'object' && S.rules !== null ? S.rules.thresholds : { review: 40, block: 70 }
  histBox.replaceChildren(scoreHistogram(bins, thresholds, t('scoreHistAria')))

  const ranked = [...S.ruleHits.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)
  if (ranked.length === 0) {
    rulesBox.replaceChildren(empty(t('noRuleHits')))
  } else {
    const top = ranked[0]?.[1] ?? 1
    rulesBox.replaceChildren(
      el(
        'ul',
        { class: 'rank' },
        ...ranked.map(([id, hits]) =>
          el(
            'li',
            {},
            el('span', { class: 'rank-icon' }, icon(id)),
            el('div', { class: 'rank-main' }, el('span', { class: 'rank-name' }, ruleTitle(id)), hbar(hits / top)),
            el('span', { class: 'mono rank-n' }, num(hits)),
          ),
        ),
      ),
    )
  }
}

function renderAlerts(): void {
  const recent = S.txs.filter((x) => x.decision !== 'approve').slice(0, 6)
  const sig = recent.map((x) => x.id).join('|')
  if (sig === alertsSig) return
  alertsSig = sig
  if (recent.length === 0) {
    alertsBox.replaceChildren(empty(t('noAlerts')))
    return
  }
  alertsBox.replaceChildren(
    el(
      'ul',
      { class: 'alerts' },
      ...recent.map((tx) => {
        const btn = el(
          'button',
          { type: 'button', class: 'alert' },
          el('span', { class: 'alert-main' }, el('strong', {}, merchantName(tx.merchant)), el('span', { class: 'muted mono' }, `${clock(tx.at)} · •••• ${tx.card}`)),
          el('span', { class: 'alert-side' }, el('span', { class: 'mono' }, colones(tx.amountCrc)), badge(tx.decision)),
        )
        btn.addEventListener('click', () => openDrawer(tx, btn))
        return el('li', {}, btn)
      }),
    ),
  )
}

function update(force = false): void {
  setKpi('total', num(S.total), S.spark.total)
  setKpi('approval', S.total ? percent(approvalRate()) : '—', S.spark.approval)
  setKpi('open', num(openCases().length), S.spark.open)
  setKpi('blocked', compactCrc(S.blockedCrc), S.spark.blocked)
  setKpi('latency', S.latencies.length ? decimal(median(S.latencies), 1) : '—', S.spark.latency)
  renderAlerts()
  const now = performance.now()
  if (force || now - lastChart > 500) {
    lastChart = now
    renderCharts()
  }
}

export const overview: View = { id: 'overview', root, build, update }
