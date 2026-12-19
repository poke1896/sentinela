import { el, icon, setVar } from './dom.js'
import { decisionLabel, num, t } from './i18n.js'
import type { Decision } from './types.js'

export const zoneOf = (score: number): Decision => (score >= 70 ? 'block' : score >= 40 ? 'review' : 'approve')

export function badge(d: Decision): HTMLElement {
  return el('span', { class: `badge badge-${d}` }, el('span', { class: 'badge-dot', 'aria-hidden': 'true' }), decisionLabel(d))
}

export function scoreMeter(score: number): HTMLElement {
  const meter = el('span', { class: `meter meter-${zoneOf(score)}`, 'aria-hidden': 'true' }, el('i'))
  setVar(meter, '--w', `${Math.min(100, Math.max(0, score))}%`)
  return el('span', { class: 'score-cell' }, el('span', { class: 'mono score-num' }, num(score)), meter)
}

export function panel(title: string, note?: string, extraClass = ''): { root: HTMLElement; body: HTMLElement; head: HTMLElement } {
  const body = el('div', { class: 'panel-body' })
  const head = el('div', { class: 'panel-head' }, el('h2', {}, title), note ? el('p', { class: 'panel-note' }, note) : null)
  return { root: el('section', { class: `panel ${extraClass}`.trim() }, head, body), body, head }
}

export const empty = (msg: string): HTMLElement => el('p', { class: 'empty' }, msg)

export function pageIntro(msg: string): HTMLElement {
  return el('p', { class: 'page-intro' }, msg)
}

/** Horizontal bar whose width is set through a CSS custom property (CSP-safe). */
export function hbar(fraction: number, cls = ''): HTMLElement {
  const bar = el('span', { class: `hbar ${cls}`.trim(), 'aria-hidden': 'true' }, el('i'))
  setVar(bar, '--w', `${Math.round(Math.min(1, Math.max(0, fraction)) * 1000) / 10}%`)
  return bar
}

export function copyButton(getText: () => string): HTMLButtonElement {
  const btn = el('button', { type: 'button', class: 'btn btn-ghost btn-sm copy' }, icon('copy'), el('span', {}, t('copy')))
  let timer = 0
  btn.addEventListener('click', () => {
    const label = btn.querySelector('span')
    const done = (ok: boolean) => {
      if (label) label.textContent = ok ? t('copied') : t('copyFailed')
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        if (label) label.textContent = t('copy')
      }, 1600)
    }
    navigator.clipboard.writeText(getText()).then(
      () => done(true),
      () => done(false),
    )
  })
  return btn
}

export function th(label: string, cls = ''): HTMLElement {
  return el('th', { scope: 'col', class: cls }, label)
}
