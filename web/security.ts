import type { View } from './bus.js'
import { el, icon, setVar } from './dom.js'
import { PRESETS, toBody } from './credit.js'
import { clock, num, t, type Key } from './i18n.js'
import type { Decision } from './types.js'
import { liveCard, pentestCard, threatCard } from './seccheck.js'
import { empty, pageIntro, panel, th } from './ui.js'

interface AuditEntry {
  seq: number
  at: string
  kind: 'tx_decision' | 'credit_decision' | 'auth_decision'
  subject: string
  decision: string
  score: number
  prevHash: string
  hash: string
}
interface ServerVerify {
  ok: boolean
  checked: number
  brokenAt: number | null
}
/** Index (oldest first) of the first entry that fails local verification; -1 when all pass. */
interface Local {
  broken: number
  checked: number
  noCrypto: boolean
}

const FETCH_LIMIT = 200
const SHOW_ROWS = 50
const MIN_TO_SIMULATE = 5
const REFRESH_MS = 3000

const root = el('div', { class: 'stack-v' })
let load: 'loading' | 'ok' | 'error' = 'loading'
let anchor = ''
let entries: AuditEntry[] = []
let serverVerify: ServerVerify | null = null
let tamper: { seq: number; kind: AuditEntry['kind']; from: string; to: string } | null = null
let local: Local | null = null
let generating = false
let fetching = false
let lastFetch = 0
let sig = ''

// ------------------------------------------------------------------ hashing (same canonicalisation as src/security/audit.ts)

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (value !== null && typeof value === 'object') {
    const obj = value as Record<string, unknown>
    return `{${Object.entries(obj)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`)
      .join(',')}}`
  }
  return JSON.stringify(value)
}

async function sha256hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function verifyLocal(list: readonly AuditEntry[]): Promise<Local> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return { broken: -1, checked: 0, noCrypto: true }
  const first = list[0]
  if (!first) return { broken: -1, checked: 0, noCrypto: false }
  // When the response is capped, the window starts mid-chain: trust its first prevHash as the anchor.
  let prev = list.length < FETCH_LIMIT ? anchor : first.prevHash
  for (const [i, entry] of list.entries()) {
    const { hash, ...rest } = entry
    if (entry.prevHash !== prev || (await sha256hex(`${entry.prevHash}|${canonicalJson(rest)}`)) !== hash) return { broken: i, checked: i, noCrypto: false }
    prev = hash
  }
  return { broken: -1, checked: list.length, noCrypto: false }
}

/** Entries as the browser sees them: the local copy with the simulated edit applied. */
const current = (): AuditEntry[] => (tamper ? entries.map((e) => (e.seq === tamper?.seq ? { ...e, decision: tamper.to } : e)) : entries)

// ------------------------------------------------------------------ data

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: 'no-store' })
  if (!res.ok) throw new Error(String(res.status))
  return (await res.json()) as T
}

async function refresh(): Promise<void> {
  if (fetching || tamper) return
  fetching = true
  lastFetch = Date.now()
  try {
    const [log, v] = await Promise.all([getJson<{ anchor: string; entries: AuditEntry[] }>(`/v1/audit?limit=${FETCH_LIMIT}`), getJson<ServerVerify>('/v1/audit/verify')])
    anchor = log.anchor
    entries = log.entries
    serverVerify = v
    load = 'ok'
  } catch {
    if (load === 'loading') load = 'error'
  }
  fetching = false
  const last = entries.at(-1)
  const next = `${load}|${entries.length}|${last?.hash ?? ''}|${serverVerify?.ok}`
  if (next !== sig) {
    sig = next
    local = null
    render()
  }
}

async function generateSamples(): Promise<void> {
  generating = true
  render()
  try {
    for (let round = 0; round < 2; round++) {
      for (const p of PRESETS) {
        await fetch('/v1/credit/score', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(toBody(p.values)) })
      }
    }
  } catch {
    /* the reload below shows whatever was recorded */
  }
  generating = false
  sig = ''
  await refresh()
  if (sig === '') render()
}

// ------------------------------------------------------------------ actions

function chooseTamper(list: readonly AuditEntry[]): NonNullable<typeof tamper> | null {
  const target = list[Math.max(0, list.length - 5)]
  if (!target) return null
  const to = target.kind === 'credit_decision' ? (target.decision === 'approve' ? 'decline' : 'approve') : 'approve'
  return { seq: target.seq, kind: target.kind, from: target.decision, to }
}

async function onVerify(): Promise<void> {
  local = await verifyLocal(current())
  render()
}
async function onSimulate(): Promise<void> {
  const pick = chooseTamper(entries)
  if (!pick) return
  tamper = pick
  local = await verifyLocal(current())
  render()
}
async function onRestore(): Promise<void> {
  tamper = null
  local = null
  sig = ''
  await refresh()
  render()
}

// ------------------------------------------------------------------ rendering

const shortHash = (h: string): string => `${h.slice(0, 6)}…${h.slice(-2)}`

function decisionText(kind: AuditEntry['kind'], decision: string): string {
  const keys = new Map<string, Key>(kind === 'credit_decision' ? [['approve', 'dApprove'], ['review', 'dReview'], ['decline', 'dDecline']] : [['approve', 'approve'], ['review', 'review'], ['block', 'block']])
  const key = keys.get(decision)
  return key ? t(key) : decision
}

function decisionBadge(e: AuditEntry): HTMLElement {
  const cls: Decision = e.decision === 'approve' ? 'approve' : e.decision === 'review' ? 'review' : 'block'
  return el('span', { class: `badge badge-${cls}` }, el('span', { class: 'badge-dot', 'aria-hidden': 'true' }), decisionText(e.kind, e.decision))
}

function actionButton(act: string, label: string, cls: string, handler: () => void, disabled = false, title?: string): HTMLButtonElement {
  const b = el('button', { type: 'button', class: `btn ${cls}`, 'data-act': act, disabled, title }, label)
  b.addEventListener('click', handler)
  return b
}

function statusPill(): HTMLElement {
  if (serverVerify === null) return el('span', { class: 'badge badge-review' }, t('chainUnknown'))
  return serverVerify.ok
    ? el('span', { class: 'badge badge-approve' }, el('span', { class: 'badge-dot', 'aria-hidden': 'true' }), t('chainOk', { n: num(serverVerify.checked) }))
    : el('span', { class: 'badge badge-block' }, el('span', { class: 'badge-dot', 'aria-hidden': 'true' }), t('chainBroken', { seq: serverVerify.brokenAt ?? '?' }))
}

function localLine(list: readonly AuditEntry[]): HTMLElement | null {
  if (local === null) return null
  if (local.noCrypto) return el('p', { class: 'hint warn', role: 'status' }, t('localNoCrypto'))
  const bad = local.broken >= 0
  const seqOf = list[local.broken]?.seq ?? '?'
  return el('p', { class: `hint ${bad ? 'bad' : 'ok'}`, role: 'status' }, bad ? t('localBroken', { seq: seqOf }) : t('localOk', { n: num(local.checked) }))
}

function rowStatus(i: number): HTMLElement {
  if (local === null || local.noCrypto) return el('span', { class: 'muted' }, '—')
  if (local.broken < 0 || i < local.broken) return el('span', { class: 'chip chip-approve' }, t('rowOk'))
  return el('span', { class: 'chip chip-block' }, i === local.broken ? t('rowBadHash') : t('rowBadChain'))
}

function auditTable(list: readonly AuditEntry[]): HTMLElement {
  const total = list.length
  const rows: HTMLElement[] = []
  const from = Math.max(0, total - SHOW_ROWS)
  for (const [k, e] of list.slice(from).reverse().entries()) {
    const i = total - 1 - k
    const broken = local !== null && !local.noCrypto && local.broken >= 0 && i >= local.broken
    const tr = el(
      'tr',
      { class: `row-static${broken ? ' row-broken' : ''}${tamper && e.seq === tamper.seq ? ' row-edited' : ''}` },
      el('td', { class: 'mono' }, `#${e.seq}`),
      el('td', { class: 'mono nowrap' }, clock(e.at)),
      el('td', {}, e.kind === 'credit_decision' ? t('kindCredit') : e.kind === 'auth_decision' ? t('kindAuth') : t('kindTx')),
      el('td', { class: 'mono' }, e.subject),
      el('td', {}, decisionBadge(e)),
      el('td', { class: 'mono num-r' }, num(e.score)),
      el('td', { class: 'mono', title: e.hash }, shortHash(e.hash)),
      el('td', {}, rowStatus(i)),
    )
    if (broken && local) setVar(tr, '--d', `${(i - local.broken) * 60}ms`)
    rows.push(tr)
  }
  return el(
    'div',
    { class: 'table-wrap table-wrap-flat' },
    el(
      'table',
      { class: 'table' },
      el('thead', {}, el('tr', {}, th(t('colSeq')), th(t('colTime')), th(t('colKind')), th(t('colSubject')), th(t('colDecision')), th(t('colPoints'), 'num-r'), th(t('colHash')), th(t('colStatus')))),
      el('tbody', {}, ...rows),
    ),
  )
}

function controlsPanel(): HTMLElement {
  const item = (key: Key): HTMLElement => el('li', {}, icon('check'), el('span', {}, t(key)))
  const p = panel(t('controlsTitle'), t('controlsNote'), 'span-12')
  p.body.append(
    el(
      'div',
      { class: 'controls-grid' },
      el('div', {}, el('h3', { class: 'sub-h' }, t('ctlRuntime')), el('ul', { class: 'checks' }, ...(['ctl1', 'ctl2', 'ctl3', 'ctl4', 'ctl5', 'ctl6', 'ctl7', 'ctl8', 'ctl9'] as const).map(item))),
      el('div', {}, el('h3', { class: 'sub-h' }, t('ctlCi')), el('ul', { class: 'checks' }, ...(['ctci1', 'ctci2', 'ctci3', 'ctci4', 'ctci5', 'ctci6', 'ctci7'] as const).map(item))),
    ),
  )
  return p.root
}

function render(): void {
  const focused = document.activeElement instanceof HTMLElement ? document.activeElement.dataset['act'] : undefined
  const list = current()
  const head = panel(t('auditTitle'), t('auditNote'), 'span-12')
  const actions = el(
    'div',
    { class: 'toolbar' },
    statusPill(),
    el('span', { class: 'toolbar-spacer' }),
    actionButton('verify', t('verifyBrowser'), 'btn-secondary', () => void onVerify(), list.length === 0),
    actionButton('simulate', t('simulate'), 'btn-secondary', () => void onSimulate(), list.length < MIN_TO_SIMULATE || tamper !== null, list.length < MIN_TO_SIMULATE ? t('simulateNeeds') : undefined),
    tamper ? actionButton('restore', t('restore'), 'btn-primary', () => void onRestore()) : null,
  )
  head.body.append(actions)
  const ll = localLine(list)
  if (ll) head.body.append(ll)
  if (tamper) head.body.append(el('p', { class: 'banner banner-bad', role: 'status' }, t('tamperExplain', { seq: tamper.seq, from: decisionText(tamper.kind, tamper.from), to: decisionText(tamper.kind, tamper.to) })))
  if (load === 'loading') head.body.append(empty(t('loading')))
  else if (load === 'error') head.body.append(empty(t('auditFailed')))
  else if (list.length === 0) {
    head.body.append(
      empty(t('auditEmpty')),
      el('div', { class: 'empty-actions' }, actionButton('generate', generating ? t('genBusy') : t('genSamples'), 'btn-primary', () => void generateSamples(), generating)),
    )
  } else {
    head.body.append(auditTable(list))
    if (list.length > SHOW_ROWS) head.body.append(el('p', { class: 'hint' }, t('auditShown', { n: SHOW_ROWS })))
    head.body.append(el('div', { class: 'toolbar gen-row' }, actionButton('generate', generating ? t('genBusy') : t('genSamples'), 'btn-ghost btn-sm', () => void generateSamples(), generating)))
  }
  root.replaceChildren(pageIntro(t('secIntro')), el('div', { class: 'view-grid' }, head.root, liveCard(render), threatCard(), pentestCard(), controlsPanel()))
  if (focused) root.querySelector<HTMLElement>(`[data-act="${focused}"]`)?.focus({ preventScroll: true })
}

function build(): void {
  render()
}

function update(force = false): void {
  if (force || Date.now() - lastFetch > REFRESH_MS) void refresh()
}

export const security: View = { id: 'security', root, build, update }
