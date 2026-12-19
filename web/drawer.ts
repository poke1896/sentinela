import { notifyCaseChange } from './bus.js'
import { $, el, icon, setVar } from './dom.js'
import { channelLabel, colones, countryName, dateTime, decimal, merchantName, num, reasonsOf, ruleTitle, scenarioName, t, where } from './i18n.js'
import { findCase, resolveCase } from './state.js'
import type { Tx } from './types.js'
import { badge, empty, hbar, zoneOf } from './ui.js'

let current: Tx | null = null
let opener: HTMLElement | null = null
export const isDrawerOpen = (): boolean => current !== null

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'

function row(label: string, value: string | Node, mono = false): HTMLElement {
  return el('div', { class: 'kv' }, el('dt', {}, label), el('dd', { class: mono ? 'mono' : '' }, value))
}

function section(title: string, ...children: (Node | null)[]): HTMLElement {
  return el('section', { class: 'drawer-section' }, el('h3', {}, title), ...children)
}

function breakdown(tx: Tx): HTMLElement {
  if (tx.hits.length === 0) return section(t('breakdown'), empty(t('noRulesFired')))
  const sum = tx.hits.reduce((acc, h) => acc + h.points, 0)
  const scale = Math.max(100, sum)
  const track = el('div', { class: 'stack', role: 'img', 'aria-label': `${t('breakdown')}: ${num(tx.score)} / 100` })
  tx.hits.forEach((h, i) => {
    const seg = el('span', { class: `stack-seg seg-${i % 3}`, title: `${ruleTitle(h.rule)} +${h.points}` })
    setVar(seg, '--w', `${(h.points / scale) * 100}%`)
    track.append(seg)
  })
  for (const [value, cls] of [[40, 'thr-review'], [70, 'thr-block']] as const) {
    const mark = el('span', { class: `stack-thr ${cls}`, 'aria-hidden': 'true' })
    setVar(mark, '--x', `${(value / scale) * 100}%`)
    track.append(mark)
  }
  const reasons = reasonsOf(tx)
  const list = el('ol', { class: 'hits' })
  tx.hits.forEach((h, i) => {
    list.append(
      el(
        'li',
        { class: 'hit' },
        el('span', { class: 'hit-icon' }, icon(h.rule)),
        el('div', { class: 'hit-text' }, el('strong', {}, ruleTitle(h.rule)), el('span', {}, reasons.at(i) ?? '')),
        el('span', { class: 'hit-points mono' }, `+${h.points}`),
        hbar(h.points / scale, 'hit-bar'),
      ),
    )
  })
  return section(
    t('breakdown'),
    track,
    el('div', { class: 'stack-scale mono', 'aria-hidden': 'true' }, el('span', {}, '0'), el('span', {}, '40'), el('span', {}, '70'), el('span', {}, '100')),
    list,
    sum > 100 ? el('p', { class: 'hint' }, t('cappedAt100')) : null,
  )
}

function actions(tx: Tx): HTMLElement | null {
  const found = findCase(tx.id)
  if (!found) return null
  if (found.resolution === null) {
    return section(
      t('analystActions'),
      el(
        'div',
        { class: 'actions' },
        el('button', { type: 'button', class: 'btn btn-danger', id: 'act-fraud' }, t('confirmFraud')),
        el('button', { type: 'button', class: 'btn btn-secondary', id: 'act-legit' }, t('markLegit')),
      ),
      el('p', { class: 'hint' }, t('localOnly')),
    )
  }
  const agrees = (found.resolution.verdict === 'fraud') === tx.truth.fraud
  return section(
    t('analystActions'),
    el('p', { class: 'resolution' }, found.resolution.verdict === 'fraud' ? t('resolvedAsFraud') : t('resolvedAsLegit')),
    el('p', { class: `hint ${agrees ? 'ok' : 'warn'}` }, agrees ? t('agreeYes') : t('agreeNo')),
  )
}

function render(): void {
  const tx = current
  const host = $('drawer')
  if (!tx) return
  const prev = document.activeElement instanceof HTMLElement ? document.activeElement.id : ''
  const profile = tx.profile
  const zone = zoneOf(tx.score)
  const head = el(
    'header',
    { class: 'drawer-head' },
    el(
      'div',
      { class: 'drawer-title' },
      el('p', { class: 'eyebrow' }, t('details')),
      el('h2', { id: 'drawer-title' }, merchantName(tx.merchant)),
      el('p', { class: 'muted' }, `MCC ${tx.mcc} · ${where(tx.city, tx.country, tx.channel)}`),
    ),
    el('button', { type: 'button', class: 'btn btn-ghost btn-icon', id: 'drawer-close', 'aria-label': t('close') }, icon('close')),
  )
  const summary = el(
    'div',
    { class: 'drawer-summary' },
    el('div', {}, el('p', { class: 'big mono' }, colones(tx.amountCrc)), badge(tx.decision)),
    el('div', { class: `score-big score-${zone}` }, el('span', { class: 'label' }, t('riskScore')), el('span', { class: 'value mono' }, num(tx.score))),
  )
  const profileList = el(
    'dl',
    { class: 'kvs' },
    row(t('profPrior'), num(profile.txCount), true),
    row(t('profTypical'), profile.txCount > 0 ? colones(profile.typicalCrc) : '—', true),
    row(t('profCountries'), profile.knownCountries.length ? profile.knownCountries.map(countryName).join(', ') : t('none')),
    row(t('profDevices'), num(profile.knownDevices), true),
    row(t('profLastCity'), profile.lastCity ?? '—'),
  )
  const original = tx.currency === 'USD' ? `US$ ${decimal(tx.amount, 2)}` : colones(tx.amount)
  const tech = el(
    'dl',
    { class: 'kvs' },
    row(t('techId'), tx.id, true),
    row(t('techAt'), dateTime(tx.at)),
    row('MCC', tx.mcc, true),
    row(t('colChannel'), channelLabel(tx.channel)),
    row(t('colCard'), `•••• ${tx.card}`, true),
    row(t('techOriginal'), `${original}${tx.currency === 'USD' ? ' (USD)' : ' (CRC)'}`, true),
    row(t('techConverted'), colones(tx.amountCrc), true),
    row(t('techLatency'), `${decimal(tx.latencyMicros, 1)} µs`, true),
  )
  const truth = el(
    'p',
    { class: `truth ${tx.truth.fraud ? 'truth-fraud' : 'truth-legit'}` },
    el('strong', {}, `${t('truthTitle')}: `),
    tx.truth.fraud ? `${t('truthFraud')}${tx.truth.scenario ? ` (${scenarioName(tx.truth.scenario)})` : ''}` : t('truthLegit'),
  )
  host.replaceChildren(
    head,
    el('div', { class: 'drawer-body' }, summary, breakdown(tx), section(t('cardProfile'), profileList), section(t('technical'), tech, truth), actions(tx)),
  )
  $('drawer-close').addEventListener('click', closeDrawer)
  document.getElementById('act-fraud')?.addEventListener('click', () => {
    resolveCase(tx.id, 'fraud')
    render()
    notifyCaseChange()
  })
  document.getElementById('act-legit')?.addEventListener('click', () => {
    resolveCase(tx.id, 'legit')
    render()
    notifyCaseChange()
  })
  if (prev) document.getElementById(prev)?.focus()
}

export function openDrawer(tx: Tx, from: HTMLElement | null): void {
  opener = from
  current = tx
  render()
  $('drawer-root').hidden = false
  document.body.classList.add('no-scroll')
  $('app').inert = true
  $('drawer-close').focus()
}

export function refreshDrawer(): void {
  if (current) render()
}

export function closeDrawer(): void {
  if (!current) return
  current = null
  $('drawer-root').hidden = true
  document.body.classList.remove('no-scroll')
  $('app').inert = false
  const target = opener && document.contains(opener) ? opener : $('main')
  opener = null
  target.focus()
}

document.addEventListener('keydown', (e) => {
  if (!current) return
  if (e.key === 'Escape') {
    e.preventDefault()
    closeDrawer()
    return
  }
  if (e.key !== 'Tab') return
  const nodes = [...$('drawer').querySelectorAll<HTMLElement>(FOCUSABLE)].filter((n) => !n.hasAttribute('disabled'))
  const first = nodes[0]
  const last = nodes[nodes.length - 1]
  if (!first || !last) return
  if (!$('drawer').contains(document.activeElement)) {
    e.preventDefault()
    first.focus()
  } else if (e.shiftKey && document.activeElement === first) {
    e.preventDefault()
    last.focus()
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault()
    first.focus()
  }
})

document.addEventListener('click', (e) => {
  if (e.target === document.getElementById('scrim')) closeDrawer()
})
