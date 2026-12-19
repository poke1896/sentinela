import type { View } from './bus.js'
import { el, icon } from './dom.js'
import { openDrawer } from './drawer.js'
import { channelLabel, clock, colones, merchantName, num, t, where } from './i18n.js'
import { MAX_TXS, S } from './state.js'
import type { Channel, Decision, Tx } from './types.js'
import { badge, scoreMeter, th } from './ui.js'

const root = el('div', { class: 'stack-v' })
const filters = { decision: 'all' as 'all' | Decision, channel: 'all' as 'all' | Channel, q: '' }
let tbody: HTMLTableSectionElement
let count: HTMLElement
let note: HTMLElement
let emptyBox: HTMLElement
let lastSeq = 0

const matches = (tx: Tx): boolean => {
  if (filters.decision !== 'all' && tx.decision !== filters.decision) return false
  if (filters.channel !== 'all' && tx.channel !== filters.channel) return false
  const q = filters.q.trim().toLowerCase()
  if (!q) return true
  return tx.card.includes(q) || tx.merchant.toLowerCase().includes(q) || merchantName(tx.merchant).toLowerCase().includes(q) || tx.id.toLowerCase().includes(q)
}

function makeRow(tx: Tx): HTMLTableRowElement {
  const open = el('button', { type: 'button', class: 'row-link' }, merchantName(tx.merchant))
  const tr = el(
    'tr',
    { class: `row row-${tx.decision}` },
    el('td', { class: 'mono nowrap' }, clock(tx.at)),
    el('td', { class: 'mono c-id', title: tx.id }, `${tx.id.slice(0, 8)}…`),
    el('td', { class: 'mono nowrap c-card' }, `•••• ${tx.card}`),
    el('td', {}, open, el('span', { class: 'sub mono' }, `MCC ${tx.mcc}`)),
    el('td', { class: 'nowrap c-channel' }, el('span', { class: 'chan' }, icon(tx.channel), channelLabel(tx.channel))),
    el('td', { class: 'c-loc' }, where(tx.city, tx.country, tx.channel)),
    el('td', { class: 'mono num-r nowrap' }, colones(tx.amountCrc)),
    el('td', {}, scoreMeter(tx.score)),
    el('td', {}, badge(tx.decision)),
  )
  tr.addEventListener('click', () => openDrawer(tx, open))
  return tr
}

function refreshMeta(): void {
  count.textContent = `${num(tbody.rows.length)} ${t('shown')} · ${num(Math.min(S.txs.length, MAX_TXS))} / ${MAX_TXS}`
  note.textContent = S.paused ? t('pausedHint') : ''
  emptyBox.hidden = tbody.rows.length > 0
  emptyBox.textContent = S.txs.length === 0 ? t('waiting') : t('noMatches')
}

function renderAll(): void {
  const rows = S.txs.filter(matches).map(makeRow)
  tbody.replaceChildren(...rows)
  lastSeq = S.seq
  refreshMeta()
}

function select(id: string, label: string, options: [string, string][], value: string, onChange: (v: string) => void): HTMLElement {
  const sel = el('select', { id, class: 'input', 'aria-label': label }, ...options.map(([v, text]) => el('option', { value: v, selected: v === value }, text)))
  sel.addEventListener('change', () => {
    onChange(sel.value)
    renderAll()
  })
  return sel
}

function build(): void {
  const search = el('input', { type: 'search', class: 'input', id: 'tx-search', placeholder: t('searchPlaceholder'), 'aria-label': t('search'), value: filters.q, autocomplete: 'off' })
  let timer = 0
  search.addEventListener('input', () => {
    window.clearTimeout(timer)
    timer = window.setTimeout(() => {
      filters.q = search.value
      renderAll()
    }, 150)
  })
  count = el('span', { class: 'muted' })
  note = el('span', { class: 'note-paused', role: 'status' })
  emptyBox = el('p', { class: 'empty' })
  tbody = el('tbody')
  const table = el(
    'table',
    { class: 'table table-tx' },
    el('thead', {}, el('tr', {}, th(t('colTime')), th(t('colId'), 'c-id'), th(t('colCard'), 'c-card'), th(t('colMerchant')), th(t('colChannel'), 'c-channel'), th(t('colLocation'), 'c-loc'), th(t('colAmount'), 'num-r'), th(t('colScore')), th(t('colDecision')))),
    tbody,
  )
  root.replaceChildren(
    el(
      'div',
      { class: 'toolbar' },
      select('f-decision', t('filterDecision'), [['all', t('allDecisions')], ['approve', t('approve')], ['review', t('review')], ['block', t('block')]], filters.decision, (v) => {
        filters.decision = v === 'approve' || v === 'review' || v === 'block' ? v : 'all'
      }),
      select('f-channel', t('filterChannel'), [['all', t('allChannels')], ['pos', t('pos')], ['atm', t('atm')], ['ecommerce', t('ecommerce')]], filters.channel, (v) => {
        filters.channel = v === 'pos' || v === 'atm' || v === 'ecommerce' ? v : 'all'
      }),
      search,
      el('span', { class: 'toolbar-spacer' }),
      note,
      count,
    ),
    el('div', { class: 'table-wrap' }, table, emptyBox),
  )
  renderAll()
}

function update(): void {
  const fresh: Tx[] = []
  for (const tx of S.txs) {
    if (tx.seq <= lastSeq) break
    if (matches(tx)) fresh.push(tx)
  }
  lastSeq = S.seq
  if (fresh.length > 0) {
    tbody.prepend(...fresh.map(makeRow))
    while (tbody.rows.length > MAX_TXS) tbody.deleteRow(tbody.rows.length - 1)
  }
  refreshMeta()
}

export const transactions: View = { id: 'transactions', root, build, update }
