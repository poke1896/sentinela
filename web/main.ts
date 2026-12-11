type Decision = 'approve' | 'review' | 'block'
type Channel = 'pos' | 'atm' | 'ecommerce'

interface LiveTx {
  id: string
  at: string
  card: string
  merchant: string
  city: string | null
  country: string
  channel: Channel
  amountCrc: number
  score: number
  decision: Decision
  reasons: string[]
  truth: { fraud: boolean; scenario: string | null }
}

interface Evaluation {
  flagged: { precision: number; recall: number; falsePositiveRate: number }
  byScenario: Record<string, { attacks: number; attacksStopped: number; attackRate: number }>
  attacks: { total: number; stopped: number; rate: number }
  money: { rate: number }
  latencyMicros: { p50: number }
}

// ------------------------------------------------------------------ words

const SCENARIO = new Map<string, string>(Object.entries({
  card_testing: 'Cobros de prueba con una tarjeta robada',
  account_takeover: 'Alguien entró a la cuenta para comprar en línea',
  cloned_card: 'Tarjeta clonada usada en otra ciudad',
  stolen_card_spree: 'Tarjeta robada usada en varias tiendas seguidas',
  night_atm: 'Retiros grandes de madrugada',
}))
const RULE_TITLE = new Map<string, string>(Object.entries({
  velocity: 'Demasiadas compras seguidas',
  amount_anomaly: 'Un monto fuera de lo normal',
  impossible_travel: 'Viajes imposibles',
  card_testing: 'Cobros de prueba',
  new_country: 'Un país donde nunca se había usado',
  night_cash: 'Movimientos de madrugada',
  risky_merchant: 'Comercios de alto riesgo',
  new_device: 'Un teléfono o computadora nuevo',
}))
const COUNTRY: Record<string, string> = {
  CR: 'Costa Rica', US: 'Estados Unidos', PA: 'Panamá', NI: 'Nicaragua', NG: 'Nigeria',
  RO: 'Rumania', VN: 'Vietnam', BR: 'Brasil', RU: 'Rusia', CN: 'China',
}
const VERDICT: Record<Decision, string> = { approve: 'Aprobada', review: 'Para revisar', block: 'Bloqueada' }

// ------------------------------------------------------------------ icons (stroke paths)

const ICON = new Map<string, string>(Object.entries({
  pos: 'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM2 10h20M6 15h4',
  atm: 'M3 6h18v12H3zM12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6M6.5 9.5v.01M17.5 14.5v.01',
  ecommerce: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3',
  velocity: 'M13 2 4 14h7l-1 8 9-12h-7z',
  amount_anomaly: 'M3 17l6-6 4 4 8-8M15 7h6v6',
  impossible_travel: 'M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21zM12 7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 1 0 0-5',
  card_testing: 'M11 4a7 7 0 1 0 0 14 7 7 0 1 0 0-14M21 21l-5-5',
  new_country: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3',
  night_cash: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z',
  risky_merchant: 'M12 3 2 20h20zM12 10v4M12 17v.01',
  new_device: 'M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM11 18h2',
}))

function icon(name: string): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(ns, 'path')
  path.setAttribute('d', ICON.get(name) ?? ICON.get('pos') ?? '')
  svg.append(path)
  return svg
}

// ------------------------------------------------------------------ helpers

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const num = (n: number) => Math.round(n).toLocaleString('es-CR')
const colones = (n: number) => `₡${num(n)}`
const percent = (x: number) => `${(x * 100).toLocaleString('es-CR', { maximumFractionDigits: 1 })} %`
const time = (iso: string) =>
  new Date(iso).toLocaleTimeString('es-CR', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Costa_Rica' })

/** Tiny DOM builder: text always goes through textContent, never innerHTML. */
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v)
  for (const child of children) node.append(child)
  return node
}

function where(t: LiveTx): string {
  if (t.channel === 'ecommerce') return `en línea desde ${COUNTRY[t.country] ?? t.country}`
  return t.city ? `en ${t.city}` : `en ${COUNTRY[t.country] ?? t.country}`
}

// ------------------------------------------------------------------ state

const stats = { total: 0, fraudStoppedCrc: 0 }
const last100: Decision[] = []
let rate = 8
let seed = Math.floor(Math.random() * 900_000) + 1
let paused = false
let source: EventSource | null = null

// ------------------------------------------------------------------ rendering

const dots = $('dots')
for (let i = 0; i < 100; i++) dots.append(el('span'))

function renderHundred(): void {
  const cells = dots.children
  for (let i = 0; i < 100; i++) {
    const d = last100.at(i)
    const cell = cells.item(i) as HTMLElement
    const wanted = d ?? ''
    if (cell.dataset.d !== wanted) {
      cell.className = d ? `${d} ${i === last100.length - 1 ? 'fresh' : ''}` : ''
      cell.dataset.d = wanted
    }
  }
  const count = (d: Decision) => last100.filter((x) => x === d).length
  $('n-approve').textContent = String(count('approve'))
  $('n-review').textContent = String(count('review'))
  $('n-block').textContent = String(count('block'))
  dots.setAttribute(
    'aria-label',
    `De las últimas ${last100.length} compras: ${count('approve')} aprobadas, ${count('review')} para revisar y ${count('block')} bloqueadas`,
  )
}

function renderSummary(): void {
  const parts: (Node | string)[] = ['En esta sesión revisamos ', el('b', {}, `${num(stats.total)} compras`)]
  if (stats.fraudStoppedCrc > 0) parts.push(' y detuvimos ', el('b', {}, colones(stats.fraudStoppedCrc)), ' en intentos de fraude.')
  else parts.push('. Todavía no aparece ningún fraude.')
  $('summary').replaceChildren(...parts)
}

function addToFeed(t: LiveTx): void {
  const feed = $('feed')
  const row = el(
    'li',
    { class: t.decision },
    el('span', { class: 'icon' }, icon(t.channel)),
    el('span', { class: 'what' }, el('strong', {}, t.merchant), el('span', {}, `Tarjeta terminada en ${t.card}, ${where(t)}, ${time(t.at)}`)),
    el('span', { class: 'money' }, colones(t.amountCrc), el('small', {}, el('span', { class: `verdict ${t.decision}` }, VERDICT[t.decision]))),
  )
  feed.prepend(row)
  while (feed.children.length > 9) feed.lastElementChild?.remove()
}

function addCase(t: LiveTx): void {
  const list = $('cases')
  $('no-cases').hidden = true
  const verb = t.decision === 'block' ? 'Bloqueamos' : 'Apartamos para revisión'
  const truth = t.truth.fraud
    ? el('p', { class: 'truth fraud' }, `Resultado: era fraude. ${SCENARIO.get(t.truth.scenario ?? '') ?? ''}.`)
    : el('p', { class: 'truth legit' }, 'Resultado: era el cliente. Una persona lo confirma en segundos y la compra sigue.')
  const item = el(
    'li',
    { class: `case enter ${t.decision}` },
    el('h3', {}, `${verb} un cobro de ${colones(t.amountCrc)} en ${t.merchant.toLowerCase()} ${where(t)}`),
    el('p', {}, `Tarjeta terminada en ${t.card}, ${time(t.at)}, con nivel de riesgo ${t.score} de 100. Por qué:`),
    el('ul', {}, ...t.reasons.map((r) => el('li', {}, r))),
    truth,
  )
  list.prepend(item)
  while (list.children.length > 4) list.lastElementChild?.remove()
}

// ------------------------------------------------------------------ live stream

function onTx(t: LiveTx): void {
  stats.total += 1
  if (t.truth.fraud && t.decision !== 'approve') stats.fraudStoppedCrc += t.amountCrc
  last100.push(t.decision)
  if (last100.length > 100) last100.shift()
  renderHundred()
  renderSummary()
  addToFeed(t)
  if (t.decision !== 'approve') addCase(t)
}

function setStatus(on: boolean, text: string): void {
  const chip = $('live')
  chip.classList.toggle('on', on)
  const label = chip.querySelector('.label')
  if (label) label.textContent = text
}

function connect(): void {
  source?.close()
  source = new EventSource(`/v1/stream?seed=${seed}&rate=${rate}`)
  source.addEventListener('open', () => setStatus(true, 'En vivo'))
  source.addEventListener('tx', (e) => onTx(JSON.parse((e as MessageEvent<string>).data) as LiveTx))
  // Each stream lasts about 50 seconds (friendly to serverless hosting); then a new simulated day begins
  source.addEventListener('end', (e) => {
    seed = (JSON.parse((e as MessageEvent<string>).data) as { nextSeed: number }).nextSeed
    if (!paused) connect()
  })
  source.addEventListener('error', () => setStatus(false, 'Reconectando'))
}

for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-rate]')) {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-rate]').forEach((b) => b.setAttribute('aria-checked', 'false'))
    btn.setAttribute('aria-checked', 'true')
    rate = Number(btn.dataset.rate)
    if (!paused) connect()
  })
}

const pauseBtn = $<HTMLButtonElement>('pause')
pauseBtn.addEventListener('click', () => {
  paused = !paused
  pauseBtn.textContent = paused ? 'Continuar' : 'Pausar'
  pauseBtn.setAttribute('aria-pressed', String(paused))
  if (paused) {
    source?.close()
    setStatus(false, 'En pausa')
  } else {
    seed += 1
    connect()
  }
})

// ------------------------------------------------------------------ static sections

async function loadExchangeRate(): Promise<void> {
  const fx = $('fx')
  try {
    const r = (await (await fetch('/v1/exchange-rate')).json()) as { rate: number; source: string }
    const value = `₡${r.rate.toLocaleString('es-CR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    fx.replaceChildren('Dólar hoy: ', el('strong', {}, value), r.source === 'hacienda' ? ', según Hacienda' : ' (valor de respaldo)')
  } catch {
    fx.textContent = 'Dólar hoy: sin conexión con Hacienda'
  }
}

/** Widths are set through the CSSOM: the page's CSP forbids inline style attributes. */
function bar(fraction: number): HTMLElement {
  const b = el('b', fraction < 0.75 ? { class: 'low' } : {})
  requestAnimationFrame(() => {
    b.style.width = `${Math.round(fraction * 100)}%`
  })
  return b
}

async function loadEvaluation(): Promise<void> {
  const box = $('eval')
  try {
    const ev = (await (await fetch('/v1/evaluation')).json()) as Evaluation
    const fact = (big: string, small: string) => el('div', { class: 'fact' }, el('strong', {}, big), el('span', {}, small))
    const perThousand = ev.flagged.falsePositiveRate * 1000
    const attacks = el(
      'div',
      { class: 'attacks' },
      el('h3', {}, 'Ataques detenidos, por tipo'),
      ...Object.entries(ev.byScenario).map(([key, s]) =>
        el(
          'div',
          { class: 'attack' },
          el('span', {}, SCENARIO.get(key) ?? key),
          el('span', { class: 'track', role: 'img', 'aria-label': `${percent(s.attackRate)} detenidos` }, bar(s.attackRate)),
          el('em', {}, percent(s.attackRate)),
        ),
      ),
      el(
        'p',
        { class: 'muted' },
        `Contando compra por compra, marca el ${percent(ev.flagged.recall)} de las fraudulentas: las primeras compras de un ataque se parecen mucho a las normales. ` +
          `Cada decisión tarda unos ${ev.latencyMicros.p50.toLocaleString('es-CR')} microsegundos.`,
      ),
    )
    box.replaceChildren(
      fact(`${Math.round(ev.attacks.rate * 100)} de 100`, 'ataques se detienen antes de terminar'),
      fact(percent(ev.money.rate), 'del dinero que intentaron robar queda protegido'),
      fact(`${Math.round(ev.flagged.precision * 10)} de 10`, 'alertas son fraude de verdad'),
      fact(`${perThousand < 1 ? 'Menos de 1' : num(perThousand)} de 1000`, 'clientes honestos reciben una alerta por error'),
      attacks,
    )
  } catch {
    box.replaceChildren(el('p', { class: 'empty' }, 'No se pudieron cargar los resultados. Recargue la página para intentarlo de nuevo.'))
  }
}

async function loadRules(): Promise<void> {
  try {
    const r = (await (await fetch('/v1/rules')).json()) as {
      thresholds: { review: number; block: number }
      rules: { id: string; description: string }[]
    }
    $('thresholds').textContent =
      `Cada señal suma puntos. Desde ${r.thresholds.review} puntos la compra se aparta para que una persona la revise; ` +
      `desde ${r.thresholds.block}, se bloquea de una vez.`
    $('rules').replaceChildren(
      ...r.rules.map((rule) =>
        el('li', {}, el('span', { class: 'icon' }, icon(rule.id)), el('div', {}, el('strong', {}, RULE_TITLE.get(rule.id) ?? rule.id), el('span', {}, rule.description))),
      ),
    )
  } catch {
    /* the section keeps its heading; nothing else to show */
  }
}

void loadExchangeRate()
void loadEvaluation()
void loadRules()
connect()
