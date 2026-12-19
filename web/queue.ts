import { notifyCaseChange, type View } from './bus.js'
import { el } from './dom.js'
import { openDrawer } from './drawer.js'
import { age, clock, colones, merchantName, num, percent, t, where } from './i18n.js'
import { S, analystStats, openCases, resolvedCases, resolveCase } from './state.js'
import type { Case } from './types.js'
import { empty, scoreMeter, th } from './ui.js'

const root = el('div', { class: 'stack-v' })
let tab: 'open' | 'resolved' = 'open'
let stats: HTMLElement
let listBox: HTMLElement
let sig = ''
const ages = new Map<string, HTMLElement>()

function metric(label: string, value: string, note: string): HTMLElement {
  return el('article', { class: 'kpi kpi-plain' }, el('p', { class: 'kpi-label' }, label), el('p', { class: 'kpi-value mono' }, value), el('p', { class: 'kpi-note' }, note))
}

function caseRow(c: Case): HTMLTableRowElement {
  const tx = c.tx
  const open = el('button', { type: 'button', class: 'row-link' }, merchantName(tx.merchant))
  const ageCell = el('td', { class: 'mono nowrap' }, age(Date.now() - c.openedAt))
  ages.set(tx.id, ageCell)
  const last =
    c.resolution === null
      ? el('td', { class: 'nowrap actions-cell' }, resolveBtn(c, 'fraud'), resolveBtn(c, 'legit'))
      : el(
          'td',
          { class: 'nowrap' },
          el('span', { class: `chip ${c.resolution.verdict === 'fraud' ? 'chip-block' : 'chip-approve'}` }, c.resolution.verdict === 'fraud' ? t('fraud') : t('legit')),
          ' ',
          el('span', { class: 'sub' }, `${t('colTruth')}: ${tx.truth.fraud ? t('fraud') : t('legit')}`),
        )
  const tr = el(
    'tr',
    { class: 'row' },
    ageCell,
    el('td', { class: 'mono nowrap' }, clock(tx.at)),
    el('td', { class: 'mono nowrap c-card' }, `•••• ${tx.card}`),
    el('td', {}, open, el('span', { class: 'sub' }, where(tx.city, tx.country, tx.channel))),
    el('td', { class: 'mono num-r nowrap' }, colones(tx.amountCrc)),
    el('td', {}, scoreMeter(tx.score)),
    last,
  )
  tr.addEventListener('click', (e) => {
    if (e.target instanceof Element && e.target.closest('.btn')) return
    openDrawer(tx, open)
  })
  return tr
}

function resolveBtn(c: Case, verdict: 'fraud' | 'legit'): HTMLButtonElement {
  const btn = el('button', { type: 'button', class: `btn btn-sm ${verdict === 'fraud' ? 'btn-danger' : 'btn-secondary'}` }, verdict === 'fraud' ? t('confirmShort') : t('legitShort'))
  btn.setAttribute('aria-label', `${verdict === 'fraud' ? t('confirmFraud') : t('markLegit')}: ${merchantName(c.tx.merchant)} ${colones(c.tx.amountCrc)}`)
  btn.addEventListener('click', () => {
    resolveCase(c.tx.id, verdict)
    notifyCaseChange()
  })
  return btn
}

function renderStats(): void {
  const s = analystStats()
  stats.replaceChildren(
    metric(t('kpiOpen'), num(s.open), t('qOpenNote')),
    metric(t('qResolved'), num(s.resolved), t('kpiSession')),
    metric(t('qAgree'), s.resolved ? percent(s.agreed / s.resolved) : '—', t('qAgreeNote')),
  )
}

function renderList(): void {
  ages.clear()
  const items = tab === 'open' ? [...openCases()].sort((a, b) => b.tx.score - a.tx.score || a.openedAt - b.openedAt) : [...resolvedCases()].sort((a, b) => (b.resolution?.at ?? 0) - (a.resolution?.at ?? 0))
  if (items.length === 0) {
    listBox.replaceChildren(empty(tab === 'open' ? t('qEmptyOpen') : t('qEmptyResolved')))
    return
  }
  listBox.replaceChildren(
    el(
      'div',
      { class: 'table-wrap' },
      el(
        'table',
        { class: 'table' },
        el('thead', {}, el('tr', {}, th(t('colAge')), th(t('colTime')), th(t('colCard'), 'c-card'), th(t('colMerchant')), th(t('colAmount'), 'num-r'), th(t('colScore')), th(tab === 'open' ? t('colActions') : t('colResolution')))),
        el('tbody', {}, ...items.map(caseRow)),
      ),
    ),
  )
}

function signature(): string {
  return `${tab}:${S.cases.map((c) => `${c.tx.id}${c.resolution ? 'r' : 'o'}`).join(',')}`
}

function build(): void {
  stats = el('div', { class: 'kpis kpis-3' })
  listBox = el('div', { class: 'panel' })
  const tabs = el('div', { class: 'tabs', role: 'tablist' })
  for (const id of ['open', 'resolved'] as const) {
    const b = el('button', { type: 'button', role: 'tab', class: 'tab', 'aria-selected': String(tab === id), id: `tab-${id}` }, id === 'open' ? t('tabOpen') : t('tabResolved'))
    b.addEventListener('click', () => {
      tab = id
      for (const x of tabs.querySelectorAll('.tab')) x.setAttribute('aria-selected', String(x === b))
      sig = ''
      update()
    })
    tabs.append(b)
  }
  root.replaceChildren(stats, tabs, listBox)
  sig = ''
  update()
}

function update(): void {
  renderStats()
  const next = signature()
  if (next !== sig) {
    sig = next
    renderList()
    return
  }
  for (const c of S.cases) {
    const cell = ages.get(c.tx.id)
    if (cell && c.resolution === null) cell.textContent = age(Date.now() - c.openedAt)
  }
}

export const queue: View = { id: 'queue', root, build, update }
