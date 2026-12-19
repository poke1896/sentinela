import type { View } from './bus.js'
import { el, icon } from './dom.js'
import { getLang, t, type Key } from './i18n.js'
import { S } from './state.js'
import { copyButton, pageIntro } from './ui.js'

const root = el('div', { class: 'stack-v' })

const pretty = (v: unknown): string => JSON.stringify(v, null, 2)

function codeBlock(label: string, body: string): HTMLElement {
  return el(
    'figure',
    { class: 'code' },
    el('figcaption', {}, el('span', {}, label), copyButton(() => body)),
    el('pre', {}, el('code', {}, body)),
  )
}

interface Endpoint {
  method: 'GET' | 'POST'
  path: string
  desc: Key
  curl: string
  response: string
  responseLabel?: string
}

function endpoints(origin: string): Endpoint[] {
  const sample = S.txs[0]
  const rulesBody = typeof S.rules === 'object' && S.rules !== null ? { thresholds: S.rules.thresholds, rules: S.rules.rules.slice(0, 2) } : {
    thresholds: { review: 40, block: 70 },
    rules: [
      { id: 'velocity', description: 'Muchas transacciones de la misma tarjeta en pocos minutos.', descriptionEn: 'Many transactions on the same card within a few minutes.' },
      { id: 'amount_anomaly', description: 'Monto muy superior al gasto habitual de la tarjeta.', descriptionEn: 'Amount far above the card’s usual spend.' },
    ],
  }
  const ev = typeof S.evaluation === 'object' && S.evaluation !== null ? S.evaluation : null
  const evalBody = ev
    ? {
        seed: ev.seed,
        transactions: ev.transactions,
        frauds: ev.frauds,
        flagged: ev.flagged,
        blocked: ev.blocked,
        attacks: ev.attacks,
        money: ev.money,
        latencyMicros: ev.latencyMicros,
        byRule: Object.fromEntries(Object.entries(ev.byRule).slice(0, 2)),
        scoreHistogram: ev.scoreHistogram.slice(0, 3),
        thresholds: ev.thresholds,
      }
    : { seed: 2026, transactions: 20000, frauds: 600, flagged: { tp: 520, fp: 90, tn: 19310, fn: 80, precision: 0.852, recall: 0.867 }, thresholds: { review: 40, block: 70 } }
  const fx = typeof S.fx === 'object' && S.fx !== null ? S.fx : { rate: 446.62, source: 'hacienda' }
  const tx = sample ? Object.fromEntries(Object.entries(sample).filter(([k]) => k !== 'seq' && k !== 'receivedAt')) : null
  const sse = tx ? `event: tx\nid: ${sample ? sample.seq : 1}\ndata: ${JSON.stringify(tx)}\n\nevent: end\ndata: {"nextSeed":2}` : 'event: tx\nid: 1\ndata: {"id":"…","score":12,"decision":"approve", …}\n\nevent: end\ndata: {"nextSeed":2}'
  return [
    {
      method: 'POST',
      path: '/v1/transactions',
      desc: 'epScore',
      curl: `curl -X POST ${origin}/v1/transactions \\\n  -H "content-type: application/json" \\\n  -H "x-api-key: $SENTINELA_API_KEY" \\\n  -d '${JSON.stringify({ id: 'tx_1001', cardId: 'card_4821', amount: 85000, currency: 'CRC', timestamp: '2026-03-14T02:41:09-06:00', channel: 'ecommerce', merchant: { name: 'Tienda digital', mcc: '5999' }, country: 'CR', deviceId: 'dev_9f3a' })}'`,
      response: pretty({ transactionId: 'tx_1001', cardId: 'card_4821', score: 60, decision: 'review', hits: [{ rule: 'velocity', points: 60, reason: '6 transacciones en 10 minutos', reasonEn: '6 transactions in 10 minutes' }], amountCrc: 85000, evaluatedAt: '2026-03-14T08:41:09.412Z' }),
    },
    { method: 'GET', path: '/v1/rules', desc: 'epRules', curl: `curl ${origin}/v1/rules`, response: pretty(rulesBody), responseLabel: 'abbr' },
    { method: 'GET', path: '/v1/evaluation', desc: 'epEval', curl: `curl ${origin}/v1/evaluation`, response: pretty(evalBody), responseLabel: 'abbr' },
    { method: 'GET', path: '/v1/exchange-rate', desc: 'epFx', curl: `curl ${origin}/v1/exchange-rate`, response: pretty(fx) },
    { method: 'GET', path: '/v1/stream?seed=1&rate=8', desc: 'epStream', curl: `curl -N "${origin}/v1/stream?seed=1&rate=8"`, response: sse, responseLabel: 'abbr' },
    { method: 'GET', path: '/health', desc: 'epHealth', curl: `curl ${origin}/health`, response: pretty({ status: 'ok', trackedCards: 0, exchangeRate: fx, webhook: null }) },
  ]
}

function build(): void {
  const origin = location.origin
  const abbr = getLang() === 'es' ? ' (abreviada)' : ' (abbreviated)'
  const cards = endpoints(origin).map((e) =>
    el(
      'article',
      { class: 'panel endpoint' },
      el('div', { class: 'panel-head endpoint-head' }, el('span', { class: `method method-${e.method.toLowerCase()}` }, e.method), el('code', { class: 'path mono' }, e.path)),
      el('div', { class: 'panel-body' }, el('p', {}, t(e.desc)), codeBlock(t('request'), e.curl), codeBlock(`${t('response')}${e.responseLabel ? abbr : ''}`, e.response)),
    ),
  )
  const spec = el('a', { class: 'btn btn-secondary', href: '/openapi.json', target: '_blank', rel: 'noopener' }, icon('external'), t('apiSpec'))
  root.replaceChildren(el('div', { class: 'page-actions' }, pageIntro(t('apiIntro')), spec), ...cards)
}

export const api: View = { id: 'api', root, build, update: () => undefined }
