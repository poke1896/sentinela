import type { View } from './bus.js'
import { el, icon } from './dom.js'
import { getLang, num, percent, RULE_POINTS, ruleTitle, t } from './i18n.js'
import { S } from './state.js'
import { empty, hbar, pageIntro, panel, th } from './ui.js'

const root = el('div', { class: 'stack-v' })
let sig = ''
const hitCells = new Map<string, HTMLElement>()

function build(): void {
  sig = ''
  update()
}

function update(): void {
  const evalState = typeof S.evaluation === 'object' && S.evaluation !== null ? 'e' : String(S.evaluation)
  const next = `${getLang()}|${typeof S.rules === 'object' && S.rules !== null ? 'r' : String(S.rules)}|${evalState}`
  if (next !== sig) {
    sig = next
    render()
  }
  for (const [id, cell] of hitCells) cell.textContent = num(S.ruleHits.get(id) ?? 0)
}

function render(): void {
  hitCells.clear()
  const p = panel(t('nav_rules'))
  if (S.rules === null) {
    p.body.append(empty(t('loading')))
  } else if (S.rules === 'error') {
    p.body.append(empty(t('rulesFailed')))
  } else {
    const rules = S.rules
    const byRule = typeof S.evaluation === 'object' && S.evaluation !== null ? S.evaluation.byRule : null
    const rows = rules.rules.map((r) => {
      const hits = el('td', { class: 'mono num-r' }, num(S.ruleHits.get(r.id) ?? 0))
      hitCells.set(r.id, hits)
      const stat = byRule?.[r.id]
      return el(
        'tr',
        { class: 'row row-static' },
        el('td', {}, el('span', { class: 'rule-name' }, icon(r.id), el('span', {}, el('strong', {}, ruleTitle(r.id)), el('span', { class: 'sub mono' }, r.id)))),
        el('td', { class: 'c-desc' }, getLang() === 'es' ? r.description : (r.descriptionEn ?? r.description)),
        el('td', { class: 'mono nowrap' }, RULE_POINTS.get(r.id) ?? '—'),
        hits,
        el('td', { class: 'num-r' }, stat ? el('span', { class: 'prec' }, el('span', { class: 'mono' }, percent(stat.precision)), hbar(stat.precision)) : el('span', { class: 'muted' }, byRule === null && S.evaluation !== 'error' ? '…' : '—')),
      )
    })
    p.body.append(
      el(
        'div',
        { class: 'table-wrap table-wrap-flat' },
        el(
          'table',
          { class: 'table' },
          el('thead', {}, el('tr', {}, th(t('colRule')), th(t('colDescription'), 'c-desc'), th(t('colPoints')), th(t('colHits'), 'num-r'), th(t('colPrecision'), 'num-r'))),
          el('tbody', {}, ...rows),
        ),
      ),
      el('p', { class: 'hint' }, t('precisionNote')),
    )
    root.replaceChildren(pageIntro(`${t('rulesIntro')} ${t('thresholdsLine', { review: rules.thresholds.review, block: rules.thresholds.block })}`), p.root)
    return
  }
  root.replaceChildren(pageIntro(t('rulesIntro')), p.root)
}

export const rules: View = { id: 'rules', root, build, update }
