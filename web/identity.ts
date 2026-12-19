import type { View } from './bus.js'
import { el, icon } from './dom.js'
import { authRuleTitle, countryName, getLang, num, percent, t, type Key } from './i18n.js'
import type { Decision } from './types.js'
import { badge, empty, hbar, pageIntro, panel, th, zoneOf } from './ui.js'

interface AuthHit {
  rule: string
  points: number
  reason: string
  reasonEn: string
}
interface AuthResult {
  user: string
  sourceIp: string
  score: number
  decision: Decision
  hits: AuthHit[]
}
interface AuthRule {
  id: string
  description: string
  descriptionEn: string
  tactic: string
  tacticEn: string
  technique: string
  techniqueEn: string
  points: number[]
}
interface AuthCatalog {
  rules: AuthRule[]
  thresholds: { review: number; block: number }
}
interface AuthEvaluation {
  byRule: Record<string, { precision: number; attackRecall: number; attacksDetected: number; attacks: number; hits: number }>
  attacks: { total: number; stopped: number; rate: number }
  flagged: { precision: number; recall: number; falsePositiveRate: number }
}

/** What the form edits (display units). */
interface Values {
  user: string
  sourceIp: string
  country: string
  outcome: 'success' | 'failure'
  mfa: 'none' | 'passed' | 'failed'
  authProtocol: '' | 'password' | 'kerberos' | 'ntlm' | 'oauth'
  newDevice: boolean
  privileged: boolean
  serviceAccount: boolean
  spnRequested: boolean
}
type AuthBody = Record<string, string | number | boolean>

const COUNTRIES = ['CR', 'US', 'PA', 'NI', 'MX', 'CO', 'ES', 'BR', 'NG', 'RO', 'RU', 'CN'] as const
const BASE: Values = { user: 'ana.mora', sourceIp: '10.20.30.40', country: 'CR', outcome: 'success', mfa: 'passed', authProtocol: 'password', newDevice: false, privileged: false, serviceAccount: false, spnRequested: false }

/** A run-unique suffix: every preset acts on fresh names and addresses, so clicking twice never mixes two runs. */
const tag = (): string => Math.random().toString(36).slice(2, 7)
const attackerIp = (): string => `203.0.113.${1 + Math.floor(Math.random() * 253)}`

export function toBody(v: Values, at?: string): AuthBody {
  return {
    user: v.user.trim(),
    sourceIp: v.sourceIp.trim(),
    country: v.country,
    outcome: v.outcome,
    mfa: v.mfa,
    newDevice: v.newDevice,
    privileged: v.privileged,
    serviceAccount: v.serviceAccount,
    ...(v.authProtocol ? { authProtocol: v.authProtocol } : {}),
    ...(v.spnRequested ? { spnRequested: true } : {}),
    ...(at ? { at } : {}),
  }
}

interface Preset {
  id: string
  label: Key
  desc: Key
  /** The events one click sends, oldest first. */
  events(): AuthBody[]
}

export const PRESETS: readonly Preset[] = [
  {
    id: 'spray',
    label: 'idPresetSpray',
    desc: 'idDescSpray',
    events() {
      const ip = attackerIp()
      const id = tag()
      const base = Date.now() - 12 * 20_000
      return Array.from({ length: 12 }, (_, i) => toBody({ ...BASE, user: `demo.${id}.${i}`, sourceIp: ip, country: 'NG', outcome: 'failure', mfa: 'none', newDevice: true }, new Date(base + i * 20_000).toISOString()))
    },
  },
  {
    id: 'kerberoast',
    label: 'idPresetKerb',
    desc: 'idDescKerb',
    events() {
      const user = `demo.${tag()}`
      const base = Date.now() - 8 * 5_000
      return Array.from({ length: 8 }, (_, i) => toBody({ ...BASE, user, mfa: 'none', authProtocol: 'kerberos', spnRequested: true }, new Date(base + i * 5_000).toISOString()))
    },
  },
  {
    id: 'travel',
    label: 'idPresetTravel',
    desc: 'idDescTravel',
    events() {
      const user = `demo.${tag()}`
      const now = Date.now()
      return [toBody({ ...BASE, user }, new Date(now - 30 * 60_000).toISOString()), toBody({ ...BASE, user, sourceIp: attackerIp(), country: 'RU', newDevice: true }, new Date(now).toISOString())]
    },
  },
  {
    id: 'legit',
    label: 'idPresetLegit',
    desc: 'idDescLegit',
    events: () => [toBody({ ...BASE, user: `demo.${tag()}` })],
  },
]

// ------------------------------------------------------------------ state

const root = el('div', { class: 'stack-v' })
const values: Values = { ...BASE }
let catalog: AuthCatalog | null | 'error' = null
let evaluation: AuthEvaluation | null | 'error' = null
let loading = false
let last: { res: AuthResult; sent: number; firstAlert: number | null; label: string } | null = null
let busy = false
let errorMsg = ''
let resultBody: HTMLElement = el('div')
let tableBody: HTMLElement = el('div')
let submitBtn = el('button', { type: 'submit' })
let presetButtons: HTMLButtonElement[] = []

const lang = (es: string, en: string): string => (getLang() === 'es' ? es : en)

// ------------------------------------------------------------------ data

async function load(): Promise<void> {
  if (loading || (catalog !== null && evaluation !== null)) return
  loading = true
  try {
    const res = await fetch('/v1/auth/rules')
    if (!res.ok) throw new Error(String(res.status))
    catalog = (await res.json()) as AuthCatalog
  } catch {
    catalog = 'error'
  }
  try {
    const res = await fetch('/v1/auth/evaluation')
    if (!res.ok) throw new Error(String(res.status))
    evaluation = (await res.json()) as AuthEvaluation
  } catch {
    evaluation = 'error'
  }
  loading = false
  renderTable()
  renderResult()
}

async function send(events: readonly AuthBody[], label: string): Promise<void> {
  busy = true
  errorMsg = ''
  syncButtons()
  let result: AuthResult | null = null
  let sent = 0
  let firstAlert: number | null = null
  try {
    for (const body of events) {
      const res = await fetch('/v1/auth/assess', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { issues?: { path: string; message: string }[] }
        errorMsg = `${t('idError')}${j.issues?.length ? ` ${j.issues.map((i) => `${i.path}: ${i.message}`).join('; ')}` : ''}`
        break
      }
      result = (await res.json()) as AuthResult
      sent += 1
      if (firstAlert === null && result.decision !== 'approve') firstAlert = sent
    }
  } catch {
    errorMsg = t('idNetError')
  }
  if (result) last = { res: result, sent, firstAlert, label }
  busy = false
  syncButtons()
  renderResult()
  renderTable()
}

function syncButtons(): void {
  submitBtn.textContent = busy ? t('calculating') : t('idEvaluate')
  submitBtn.toggleAttribute('disabled', busy)
  for (const b of presetButtons) b.toggleAttribute('disabled', busy)
}

// ------------------------------------------------------------------ result

const ruleOf = (id: string): AuthRule | undefined => (catalog !== null && catalog !== 'error' ? catalog.rules.find((r) => r.id === id) : undefined)
const techniqueOf = (r: AuthRule | undefined): string => (r ? lang(r.technique, r.techniqueEn) : '')
const tacticOf = (r: AuthRule | undefined): string => (r ? lang(r.tactic, r.tacticEn) : '')

function renderResult(): void {
  const nodes: Node[] = []
  if (errorMsg) nodes.push(el('p', { class: 'hint warn', role: 'alert' }, errorMsg))
  if (last === null) {
    nodes.push(empty(t('idEmpty')))
    resultBody.replaceChildren(...nodes)
    return
  }
  const { res, sent, firstAlert, label } = last
  const kind = zoneOf(res.score)
  nodes.push(
    el(
      'div',
      { class: 'result-top' },
      el('div', { class: 'result-decision' }, badge(res.decision), el('span', { class: 'panel-note mono' }, `${res.user} · ${res.sourceIp}`)),
      el('div', { class: `cstat cstat-hero score-${kind}` }, el('span', { class: 'cstat-label' }, t('idScore')), el('span', { class: 'value mono' }, num(res.score))),
    ),
  )
  if (sent > 1) nodes.push(el('p', { class: 'hint' }, firstAlert === null ? t('idSeqNone', { n: sent, label }) : t('idSeqAlert', { n: sent, k: firstAlert, label })))
  nodes.push(el('h3', { class: 'sub-h' }, t('idWhy')))
  if (res.hits.length === 0) {
    nodes.push(el('p', { class: 'muted' }, t('idNoHits')))
  } else {
    const rows = res.hits.map((h) => {
      const rule = ruleOf(h.rule)
      return el(
        'tr',
        { class: 'row-static' },
        el('td', {}, el('span', { class: 'rule-name' }, icon(h.rule), el('span', {}, el('strong', {}, authRuleTitle(h.rule)), el('span', { class: 'sub' }, lang(h.reason, h.reasonEn))))),
        el('td', { class: 'c-tech' }, el('span', {}, techniqueOf(rule)), el('span', { class: 'sub' }, tacticOf(rule))),
        el('td', { class: 'num-r mono' }, `+${num(h.points)}`),
        el('td', {}, hbar(h.points / 100, 'hbar-wide')),
      )
    })
    nodes.push(
      el(
        'div',
        { class: 'table-wrap table-wrap-flat' },
        el('table', { class: 'table' }, el('thead', {}, el('tr', {}, th(t('idColRule')), th(t('idColTechnique'), 'c-tech'), th(t('colPoints'), 'num-r'), th('', 'c-bar'))), el('tbody', {}, ...rows)),
      ),
    )
  }
  resultBody.replaceChildren(...nodes)
}

// ------------------------------------------------------------------ MITRE table

function renderTable(): void {
  if (catalog === null) {
    tableBody.replaceChildren(empty(t('loading')))
    return
  }
  if (catalog === 'error') {
    tableBody.replaceChildren(empty(t('idCatalogFailed')))
    return
  }
  const ev = evaluation !== null && evaluation !== 'error' ? evaluation : null
  const fired = new Set(last?.res.hits.map((h) => h.rule))
  const rows = catalog.rules.map((r) => {
    const stat = ev?.byRule[r.id]
    return el(
      'tr',
      { class: `row-static${fired.has(r.id) ? ' row-used' : ''}` },
      el('td', {}, el('span', { class: 'rule-name' }, icon(r.id), el('span', {}, el('strong', {}, authRuleTitle(r.id)), el('span', { class: 'sub mono' }, r.id)))),
      el('td', { class: 'c-tech' }, el('span', {}, techniqueOf(r)), el('span', { class: 'sub' }, tacticOf(r))),
      el('td', { class: 'c-desc c-wide' }, lang(r.description, r.descriptionEn)),
      el('td', { class: 'mono nowrap' }, [...new Set(r.points)].sort((a, b) => a - b).join(' / ')),
      el('td', { class: 'num-r' }, stat ? el('span', { class: 'prec' }, el('span', { class: 'mono' }, percent(stat.precision)), hbar(stat.precision)) : el('span', { class: 'muted' }, evaluation === null ? '…' : '—')),
      el('td', { class: 'num-r' }, stat ? el('span', { class: 'prec' }, el('span', { class: 'mono' }, percent(stat.attackRecall)), hbar(stat.attackRecall)) : el('span', { class: 'muted' }, evaluation === null ? '…' : '—')),
    )
  })
  tableBody.replaceChildren(
    el(
      'div',
      { class: 'table-wrap table-wrap-flat' },
      el(
        'table',
        { class: 'table' },
        el('thead', {}, el('tr', {}, th(t('colRule')), th(t('idColTechnique') + ' · ' + t('idColTactic'), 'c-tech'), th(t('colDescription'), 'c-desc'), th(t('colPoints')), th(t('colPrecision'), 'num-r'), th(t('idColRecall'), 'num-r'))),
        el('tbody', {}, ...rows),
      ),
    ),
    ...(ev ? [el('p', { class: 'hint' }, t('idEvalNote', { stopped: ev.attacks.stopped, total: ev.attacks.total, precision: percent(ev.flagged.precision), fp: percent(ev.flagged.falsePositiveRate, 2) }))] : []),
    el('p', { class: 'hint' }, t('idIllustrative')),
  )
}

// ------------------------------------------------------------------ form

function field(label: Key, control: HTMLElement, id: string): HTMLElement {
  return el('div', { class: 'field' }, el('label', { for: id }, t(label)), control)
}

function buildForm(): HTMLElement {
  const text = (id: string, get: () => string, put: (v: string) => void): HTMLInputElement => {
    const input = el('input', { id, class: 'input', type: 'text', autocomplete: 'off', spellcheck: 'false', maxlength: 64, required: true })
    input.value = get()
    input.addEventListener('input', () => put(input.value))
    return input
  }
  const select = (id: string, options: readonly (readonly [string, string])[], get: () => string, put: (v: string) => void): HTMLSelectElement => {
    const s = el('select', { id, class: 'input' }, ...options.map(([v, label]) => el('option', { value: v }, label)))
    s.value = get()
    s.addEventListener('change', () => put(s.value))
    return s
  }
  const check = (label: Key, id: string, get: () => boolean, put: (v: boolean) => void): HTMLElement => {
    const box = el('input', { id, type: 'checkbox' })
    box.checked = get()
    box.addEventListener('change', () => put(box.checked))
    return el('div', { class: 'check-field' }, box, el('label', { for: id }, t(label)))
  }

  presetButtons = PRESETS.map((p) => {
    const b = el('button', { type: 'button', class: 'btn btn-secondary btn-sm', title: t(p.desc) }, t(p.label))
    b.addEventListener('click', () => void send(p.events(), t(p.label)))
    return b
  })
  submitBtn = el('button', { type: 'submit', class: 'btn btn-primary' }, t('idEvaluate'))
  const form = el(
    'form',
    { class: 'credit-form' },
    el('div', { class: 'preset-row', role: 'group', 'aria-label': t('presets') }, ...presetButtons),
    el(
      'div',
      { class: 'form-grid' },
      field('idFUser', text('id-user', () => values.user, (v) => (values.user = v)), 'id-user'),
      field('idFIp', text('id-ip', () => values.sourceIp, (v) => (values.sourceIp = v)), 'id-ip'),
      field('idFCountry', select('id-country', COUNTRIES.map((c) => [c, `${countryName(c)} (${c})`] as const), () => values.country, (v) => (values.country = v)), 'id-country'),
      field('idFOutcome', select('id-outcome', [['success', t('idOk')], ['failure', t('idFail')]], () => values.outcome, (v) => (values.outcome = v === 'failure' ? 'failure' : 'success')), 'id-outcome'),
      field('idFMfa', select('id-mfa', [['none', t('idMfaNone')], ['passed', t('idMfaPassed')], ['failed', t('idMfaFailed')]], () => values.mfa, (v) => (values.mfa = v === 'none' || v === 'failed' ? v : 'passed')), 'id-mfa'),
      field('idFProto', select('id-proto', [['', t('idProtoAny')], ['password', 'password'], ['kerberos', 'Kerberos'], ['ntlm', 'NTLM'], ['oauth', 'OAuth']], () => values.authProtocol, (v) => (values.authProtocol = v === 'password' || v === 'kerberos' || v === 'ntlm' || v === 'oauth' ? v : '')), 'id-proto'),
    ),
    el('div', { class: 'check-grid' }, check('idCNewDevice', 'id-newDevice', () => values.newDevice, (v) => (values.newDevice = v)), check('idCPrivileged', 'id-privileged', () => values.privileged, (v) => (values.privileged = v)), check('idCService', 'id-service', () => values.serviceAccount, (v) => (values.serviceAccount = v)), check('idCSpn', 'id-spn', () => values.spnRequested, (v) => (values.spnRequested = v))),
    el('p', { class: 'hint' }, t('idFormHint')),
    el('div', { class: 'form-actions' }, submitBtn),
  )
  form.addEventListener('submit', (e) => {
    e.preventDefault()
    if (form.reportValidity()) void send([toBody(values)], t('idFormLabel'))
  })
  return form
}

function build(): void {
  const formPanel = panel(t('idEventTitle'), undefined, 'span-5')
  formPanel.body.append(buildForm())
  const resultPanel = panel(t('idResultTitle'), undefined, 'span-7')
  resultBody = resultPanel.body
  const tablePanel = panel(t('idMitreTitle'), t('idMitreNote'), 'span-12')
  tableBody = tablePanel.body
  root.replaceChildren(pageIntro(t('idIntro')), el('div', { class: 'view-grid' }, formPanel.root, resultPanel.root, tablePanel.root))
  syncButtons()
  renderResult()
  renderTable()
}

function update(): void {
  if (catalog === null || evaluation === null) void load()
}

export const identity: View = { id: 'identity', root, build, update }
