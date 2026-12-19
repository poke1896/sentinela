import { el, icon } from './dom.js'
import { num, RULE_POINTS, ruleTitle, t, threatName, type Key } from './i18n.js'
import type { PentestSummary } from './types.js'
import { empty, hbar, panel, th } from './ui.js'

declare const __PENTEST__: PentestSummary | null

// ------------------------------------------------------------------ live check

interface Item {
  title: Key
  why: Key
  /** true = pass, false = fail, null = not applicable here. */
  ok: boolean | null
  detail: string
}

let items: Item[] = []
let state: 'idle' | 'running' | 'done' | 'error' = 'idle'

const BIG = 'x'.repeat(17 * 1024)

async function probe(url: string, init: RequestInit): Promise<{ status: number; body: unknown }> {
  const res = await fetch(url, { cache: 'no-store', ...init })
  const body: unknown = await res.json().catch(() => null)
  return { status: res.status, body }
}

function headerItem(h: Headers, name: string, title: Key, why: Key, good: (v: string) => boolean): Item {
  const v = h.get(name)
  return { title, why, ok: v !== null && good(v), detail: v === null ? t('lvMissing') : t('lvHeaderDetail', { v: v.length > 90 ? `${v.slice(0, 87)}…` : v }) }
}

async function runLive(): Promise<Item[]> {
  const health = await fetch('/health', { cache: 'no-store' })
  const h = health.headers
  const csp = h.get('content-security-policy') ?? ''
  const out: Item[] = [
    headerItem(h, 'content-security-policy', 'lvCsp', 'lvCspWhy', (v) => v.includes("default-src 'none'")),
    headerItem(h, 'x-content-type-options', 'lvNosniff', 'lvNosniffWhy', (v) => v.toLowerCase() === 'nosniff'),
    headerItem(h, 'referrer-policy', 'lvReferrer', 'lvReferrerWhy', (v) => v === 'no-referrer'),
    {
      title: 'lvFrame',
      why: 'lvFrameWhy',
      ok: csp.includes("frame-ancestors 'none'") || /^(deny|sameorigin)$/i.test(h.get('x-frame-options') ?? ''),
      detail: t('lvHeaderDetail', { v: h.get('x-frame-options') ?? (csp.includes('frame-ancestors') ? "frame-ancestors 'none'" : t('lvMissing')) }),
    },
  ]
  if (location.protocol === 'https:') out.push(headerItem(h, 'strict-transport-security', 'lvHsts', 'lvHstsWhy', (v) => /max-age=\d{7,}/.test(v)))
  else out.push({ title: 'lvHsts', why: 'lvHstsWhy', ok: null, detail: t('lvHstsHttp') })

  const json = { 'content-type': 'application/json' }
  const bad = await probe('/v1/credit/score', { method: 'POST', headers: json, body: '{"age":"abc"}' })
  const issues = (bad.body as { issues?: unknown[] } | null)?.issues
  out.push({ title: 'lvInput', why: 'lvInputWhy', ok: bad.status === 400 && Array.isArray(issues) && issues.length > 0, detail: t('lvInputDetail', { status: bad.status, n: Array.isArray(issues) ? issues.length : 0 }) })
  const big = await probe('/v1/transactions', { method: 'POST', headers: json, body: JSON.stringify({ padding: BIG }) })
  out.push({ title: 'lvSize', why: 'lvSizeWhy', ok: big.status === 413, detail: t('lvSizeDetail', { status: big.status }) })
  const type = await probe('/v1/transactions', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{}' })
  out.push({ title: 'lvType', why: 'lvTypeWhy', ok: type.status === 415, detail: t('lvTypeDetail', { status: type.status }) })
  return out
}

function itemRow(i: Item): HTMLElement {
  const mark = i.ok === null ? el('span', { class: 'badge badge-review', title: t('liveSkipped') }, t('liveSkipped')) : i.ok ? el('span', { class: 'live-mark live-ok' }, icon('check')) : el('span', { class: 'live-mark live-bad' }, icon('close'))
  return el(
    'li',
    { class: 'live-item', 'data-ok': String(i.ok) },
    mark,
    el('div', {}, el('strong', {}, t(i.title)), el('p', { class: 'live-why' }, t(i.why)), el('p', { class: 'live-detail mono' }, i.detail)),
  )
}

export function liveCard(rerender: () => void): HTMLElement {
  const p = panel(t('liveTitle'), t('liveNote'), 'span-12')
  const busy = state === 'running'
  const btn = el('button', { type: 'button', class: 'btn btn-primary', 'data-act': 'live-run', disabled: busy }, busy ? t('liveBusy') : state === 'idle' ? t('liveRun') : t('liveRerun'))
  btn.addEventListener('click', () => {
    state = 'running'
    rerender()
    runLive().then(
      (r) => {
        items = r
        state = 'done'
        rerender()
      },
      () => {
        state = 'error'
        rerender()
      },
    )
  })
  const okCount = items.filter((i) => i.ok === true).length
  const counted = items.filter((i) => i.ok !== null).length
  p.body.append(el('div', { class: 'toolbar' }, btn, state === 'done' ? el('span', { class: `badge ${okCount === counted ? 'badge-approve' : 'badge-block'}` }, el('span', { class: 'badge-dot', 'aria-hidden': 'true' }), t('liveSummary', { ok: okCount, n: counted })) : null))
  if (state === 'idle') p.body.append(el('p', { class: 'hint' }, t('liveIdle')))
  if (state === 'error') p.body.append(el('p', { class: 'hint bad', role: 'status' }, t('liveFailed')))
  if (state === 'done') p.body.append(el('ul', { class: 'live-list', role: 'status' }, ...items.map(itemRow)))
  p.body.append(el('p', { class: 'hint' }, t('liveRate')))
  return p.root
}

// ------------------------------------------------------------------ threat map

const RULE_ORDER = ['velocity', 'amount_anomaly', 'impossible_travel', 'card_testing', 'new_country', 'night_cash', 'risky_merchant', 'new_device', 'structuring', 'account_takeover', 'sim_swap'] as const

export function threatCard(): HTMLElement {
  const p = panel(t('threatTitle'), t('threatNote'), 'span-12')
  const rows = RULE_ORDER.map((id) =>
    el(
      'tr',
      { class: 'row row-static' },
      el('td', {}, el('span', { class: 'rule-name' }, icon(id), el('span', {}, el('strong', {}, ruleTitle(id)), el('span', { class: 'sub mono' }, id)))),
      el('td', {}, threatName(id)),
      el('td', { class: 'mono nowrap' }, RULE_POINTS.get(id) ?? '—'),
    ),
  )
  p.body.append(
    el(
      'div',
      { class: 'table-wrap table-wrap-flat' },
      el('table', { class: 'table' }, el('thead', {}, el('tr', {}, th(t('colRule')), th(t('colThreat')), th(t('colPoints')))), el('tbody', {}, ...rows)),
    ),
  )
  return p.root
}

// ------------------------------------------------------------------ pentest summary

export function pentestCard(): HTMLElement {
  const p = panel(t('ptTitle'), t('ptNote'), 'span-12')
  const r = typeof __PENTEST__ === 'undefined' ? null : __PENTEST__
  if (r === null) {
    p.body.append(empty(t('ptNone')))
  } else {
    const allOk = r.failed === 0
    p.body.append(
      el(
        'div',
        { class: 'toolbar' },
        el('span', { class: `badge ${allOk ? 'badge-approve' : 'badge-block'}` }, el('span', { class: 'badge-dot', 'aria-hidden': 'true' }), t('ptSummary', { passed: num(r.passed), total: num(r.total) })),
        r.failed > 0 ? el('span', { class: 'chip chip-block' }, t('ptFailed', { n: r.failed })) : null,
        el('span', { class: 'muted' }, t('ptDate', { date: r.generatedAt })),
      ),
      el(
        'div',
        { class: 'table-wrap table-wrap-flat' },
        el(
          'table',
          { class: 'table' },
          el('thead', {}, el('tr', {}, th(t('ptCategory')), th(t('ptPassed'), 'num-r'))),
          el(
            'tbody',
            {},
            ...r.categories.map((c) =>
              el('tr', { class: 'row row-static' }, el('td', {}, c.category), el('td', { class: 'num-r' }, el('span', { class: 'prec' }, el('span', { class: 'mono' }, `${c.passed}/${c.total}`), hbar(c.total === 0 ? 0 : c.passed / c.total)))),
            ),
          ),
        ),
      ),
    )
  }
  p.body.append(el('p', { class: 'hint' }, t('ptHow')))
  return p.root
}
