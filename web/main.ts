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
  reasonsEn?: string[]
  truth: { fraud: boolean; scenario: string | null }
}

interface Evaluation {
  flagged: { precision: number; recall: number; falsePositiveRate: number }
  byScenario: Record<string, { attacks: number; attacksStopped: number; attackRate: number }>
  attacks: { total: number; stopped: number; rate: number }
  money: { rate: number }
  latencyMicros: { p50: number }
}

// ------------------------------------------------------------------ words (Spanish / English)

type Lang = 'es' | 'en'

const ES = {
  docTitle: 'Sentinela: cuidamos cada compra con tarjeta',
  skip: 'Saltar al contenido', logo: 'Sentinela, inicio', speed: 'Velocidad de la simulación', langGroup: 'Idioma',
  slow: 'Tranquilo', normal: 'Normal', fast: 'Rápido', pause: 'Pausar', resume: 'Continuar',
  fxTitle: 'Tipo de cambio de referencia (venta) que publica el Ministerio de Hacienda. Las compras en dólares se convierten con este valor.',
  h1: 'Cuidamos cada compra en menos de un parpadeo.',
  lede: 'Sentinela revisa cada pago con tarjeta en el momento en que ocurre. Si algo no cuadra, lo detiene y explica por qué, en palabras que cualquier persona entiende.',
  last100: 'Las últimas 100 compras', approved: 'Aprobadas', toReview: 'Para revisar', blocked: 'Bloqueadas',
  liveTitle: 'Compras en este momento', casesTitle: 'Casos que Sentinela atajó',
  casesNote: 'Cada caso trae sus motivos. Como los datos son simulados, también sabemos si de verdad era fraude.',
  noCases: 'Todavía no hay nada sospechoso. Las compras normales pasan sin que nadie lo note.',
  proofTitle: '¿Cómo sabemos que funciona?',
  proofNote: 'Pusimos a prueba a Sentinela con 20 000 compras simuladas en las que ya sabíamos cuáles eran fraude.',
  rulesTitle: 'Qué revisa Sentinela en cada compra',
  madeBy: 'Diseñado y desarrollado por', portfolio: 'Ver más proyectos en mi portafolio',
  simulated: 'Todos los datos son simulados: aquí no hay tarjetas reales.', devs: 'Para desarrolladores:', github: 'Ver el código en GitHub',
  opening: 'Abriendo la simulación de un día de compras en Costa Rica…',
  connecting: 'Conectando', live: 'En vivo', reconnecting: 'Reconectando', paused: 'En pausa',
  fxLoading: 'Dólar hoy: consultando…', fxToday: 'Dólar hoy: ', fxHacienda: ', según Hacienda', fxFallback: ' (valor de respaldo)', fxOffline: 'Dólar hoy: sin conexión con Hacienda',
  calculating: 'Calculando resultados…',
}
type Words = typeof ES
const EN: Words = {
  docTitle: 'Sentinela: keeping every card payment safe',
  skip: 'Skip to content', logo: 'Sentinela, home', speed: 'Simulation speed', langGroup: 'Language',
  slow: 'Calm', normal: 'Normal', fast: 'Fast', pause: 'Pause', resume: 'Resume',
  fxTitle: 'Reference (selling) exchange rate published by Costa Rica’s Ministry of Finance. Purchases in US dollars are converted with this value.',
  h1: 'We check every purchase in the blink of an eye.',
  lede: 'Sentinela reviews each card payment the moment it happens. If something doesn’t add up, it stops it and explains why, in words anyone can understand.',
  last100: 'The last 100 purchases', approved: 'Approved', toReview: 'To review', blocked: 'Blocked',
  liveTitle: 'Purchases right now', casesTitle: 'Cases Sentinela caught',
  casesNote: 'Every case comes with its reasons. Because the data is simulated, we also know whether it really was fraud.',
  noCases: 'Nothing suspicious yet. Normal purchases go through without anyone noticing.',
  proofTitle: 'How do we know it works?',
  proofNote: 'We tested Sentinela on 20,000 simulated purchases where we already knew which ones were fraud.',
  rulesTitle: 'What Sentinela checks on every purchase',
  madeBy: 'Designed and built by', portfolio: 'See more projects in my portfolio',
  simulated: 'All data is simulated: there are no real cards here.', devs: 'For developers:', github: 'View the code on GitHub',
  opening: 'Opening the simulation of a day of shopping in Costa Rica…',
  connecting: 'Connecting', live: 'Live', reconnecting: 'Reconnecting', paused: 'Paused',
  fxLoading: 'US dollar today: loading…', fxToday: 'US dollar today: ', fxHacienda: ', per the Ministry of Finance', fxFallback: ' (fallback value)', fxOffline: 'US dollar today: Ministry of Finance unavailable',
  calculating: 'Calculating results…',
}

const SCENARIO_ES = new Map<string, string>(Object.entries({
  card_testing: 'Cobros de prueba con una tarjeta robada',
  account_takeover: 'Alguien entró a la cuenta para comprar en línea',
  cloned_card: 'Tarjeta clonada usada en otra ciudad',
  stolen_card_spree: 'Tarjeta robada usada en varias tiendas seguidas',
  night_atm: 'Retiros grandes de madrugada',
}))
const SCENARIO_EN = new Map<string, string>(Object.entries({
  card_testing: 'Test charges on a stolen card',
  account_takeover: 'Someone took over the account to shop online',
  cloned_card: 'Cloned card used in another city',
  stolen_card_spree: 'Stolen card used in several shops in a row',
  night_atm: 'Big ATM withdrawals in the small hours',
}))
const RULE_TITLE_ES = new Map<string, string>(Object.entries({
  velocity: 'Demasiadas compras seguidas',
  amount_anomaly: 'Un monto fuera de lo normal',
  impossible_travel: 'Viajes imposibles',
  card_testing: 'Cobros de prueba',
  new_country: 'Un país donde nunca se había usado',
  night_cash: 'Movimientos de madrugada',
  risky_merchant: 'Comercios de alto riesgo',
  new_device: 'Un teléfono o computadora nuevo',
}))
const RULE_TITLE_EN = new Map<string, string>(Object.entries({
  velocity: 'Too many purchases in a row',
  amount_anomaly: 'An unusual amount',
  impossible_travel: 'Impossible travel',
  card_testing: 'Test charges',
  new_country: 'A country where it was never used',
  night_cash: 'Activity in the small hours',
  risky_merchant: 'High-risk merchants',
  new_device: 'A new phone or computer',
}))
const COUNTRY_ES = new Map<string, string>(Object.entries({
  CR: 'Costa Rica', US: 'Estados Unidos', PA: 'Panamá', NI: 'Nicaragua', NG: 'Nigeria',
  RO: 'Rumania', VN: 'Vietnam', BR: 'Brasil', RU: 'Rusia', CN: 'China',
}))
const COUNTRY_EN = new Map<string, string>(Object.entries({
  CR: 'Costa Rica', US: 'the United States', PA: 'Panama', NI: 'Nicaragua', NG: 'Nigeria',
  RO: 'Romania', VN: 'Vietnam', BR: 'Brazil', RU: 'Russia', CN: 'China',
}))
/** Merchant categories come from the simulator in Spanish. */
const MERCHANT_EN = new Map<string, string>(Object.entries({
  'Supermercado': 'Supermarket', 'Soda y restaurante': 'Diner and restaurant', 'Gasolinera': 'Gas station',
  'Farmacia': 'Pharmacy', 'Tienda de ropa': 'Clothing store', 'Ferretería': 'Hardware store',
  'Transporte por aplicación': 'Ride-hailing', 'Servicios públicos': 'Utilities', 'Streaming y suscripciones': 'Streaming and subscriptions',
  'Tienda en línea': 'Online store', 'Cajero automático': 'ATM', 'Tienda de electrónica': 'Electronics store',
  'Casa de cambio cripto': 'Crypto exchange', 'Envío de dinero': 'Money transfer', 'Apuestas en línea': 'Online betting',
  'Ventas directas': 'Direct sales', 'Tienda digital': 'Digital store',
}))
const VERDICT_ES: Record<Decision, string> = { approve: 'Aprobada', review: 'Para revisar', block: 'Bloqueada' }
const VERDICT_EN: Record<Decision, string> = { approve: 'Approved', review: 'To review', block: 'Blocked' }

const LANG_KEY = 'sentinela-lang'
function initialLang(): Lang {
  const fromUrl = new URLSearchParams(location.search).get('lang')
  if (fromUrl === 'es' || fromUrl === 'en') return fromUrl
  try {
    const saved = localStorage.getItem(LANG_KEY)
    if (saved === 'es' || saved === 'en') return saved
  } catch {
    /* storage blocked */
  }
  return navigator.language.toLowerCase().startsWith('es') ? 'es' : 'en'
}
let lang: Lang = initialLang()
const w = (): Words => (lang === 'es' ? ES : EN)
const scenarioName = (key: string) => (lang === 'es' ? SCENARIO_ES : SCENARIO_EN).get(key) ?? key
const ruleTitle = (id: string) => (lang === 'es' ? RULE_TITLE_ES : RULE_TITLE_EN).get(id) ?? id
const countryName = (code: string) => (lang === 'es' ? COUNTRY_ES : COUNTRY_EN).get(code) ?? code
const merchantName = (name: string) => (lang === 'es' ? name : (MERCHANT_EN.get(name) ?? name))
const verdict = (d: Decision) => {
  const v = lang === 'es' ? VERDICT_ES : VERDICT_EN
  return d === 'approve' ? v.approve : d === 'review' ? v.review : v.block
}
const locale = () => (lang === 'es' ? 'es-CR' : 'en-US')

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
const num = (n: number) => Math.round(n).toLocaleString(locale())
const colones = (n: number) => `₡${num(n)}`
const percent = (x: number) => `${(x * 100).toLocaleString(locale(), { maximumFractionDigits: 1 })}${lang === 'es' ? ' %' : '%'}`
const time = (iso: string) =>
  new Date(iso).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit', timeZone: 'America/Costa_Rica' })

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
  if (t.channel === 'ecommerce') return lang === 'es' ? `en línea desde ${countryName(t.country)}` : `online from ${countryName(t.country)}`
  return `in ${t.city ?? countryName(t.country)}`.replace(/^in /, lang === 'es' ? 'en ' : 'in ')
}

// ------------------------------------------------------------------ state

const stats = { total: 0, fraudStoppedCrc: 0 }
const last100: Decision[] = []
const feedItems: LiveTx[] = []
const caseItems: LiveTx[] = []
let rate = 8
let seed = Math.floor(Math.random() * 900_000) + 1
let paused = false
let status: 'connecting' | 'live' | 'reconnecting' | 'paused' = 'connecting'
let source: EventSource | null = null
let fx: { rate: number; source: string } | null | 'offline' = null
let evaluation: Evaluation | null | 'error' = null
let rules: { thresholds: { review: number; block: number }; rules: { id: string; description: string; descriptionEn?: string }[] } | null = null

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
    last100.length === 0
      ? lang === 'es' ? 'Aún no hay compras' : 'No purchases yet'
      : lang === 'es'
        ? `De las últimas ${last100.length} compras: ${count('approve')} aprobadas, ${count('review')} para revisar y ${count('block')} bloqueadas`
        : `Of the last ${last100.length} purchases: ${count('approve')} approved, ${count('review')} to review and ${count('block')} blocked`,
  )
}

function renderSummary(): void {
  if (stats.total === 0) {
    $('summary').textContent = w().opening
    return
  }
  const es = lang === 'es'
  const parts: (Node | string)[] = [es ? 'En esta sesión revisamos ' : 'This session we checked ', el('b', {}, `${num(stats.total)} ${es ? 'compras' : 'purchases'}`)]
  if (stats.fraudStoppedCrc > 0) {
    parts.push(es ? ' y detuvimos ' : ' and stopped ', el('b', {}, colones(stats.fraudStoppedCrc)), es ? ' en intentos de fraude.' : ' in fraud attempts.')
  } else parts.push(es ? '. Todavía no aparece ningún fraude.' : '. No fraud has shown up yet.')
  $('summary').replaceChildren(...parts)
}

function feedRow(t: LiveTx): HTMLLIElement {
  const card = lang === 'es' ? `Tarjeta terminada en ${t.card}` : `Card ending in ${t.card}`
  return el(
    'li',
    { class: t.decision },
    el('span', { class: 'icon' }, icon(t.channel)),
    el('span', { class: 'what' }, el('strong', {}, merchantName(t.merchant)), el('span', {}, `${card}, ${where(t)}, ${time(t.at)}`)),
    el('span', { class: 'money' }, colones(t.amountCrc), el('small', {}, el('span', { class: `verdict ${t.decision}` }, verdict(t.decision)))),
  )
}

function caseCard(t: LiveTx, fresh: boolean): HTMLLIElement {
  const es = lang === 'es'
  const verb = t.decision === 'block' ? (es ? 'Bloqueamos' : 'We blocked') : es ? 'Apartamos para revisión' : 'We set aside for review'
  const what = es
    ? `${verb} un cobro de ${colones(t.amountCrc)} en ${merchantName(t.merchant).toLowerCase()} ${where(t)}`
    : `${verb} a ${colones(t.amountCrc)} charge at ${merchantName(t.merchant).toLowerCase()} ${where(t)}`
  const detail = es
    ? `Tarjeta terminada en ${t.card}, ${time(t.at)}, con nivel de riesgo ${t.score} de 100. Por qué:`
    : `Card ending in ${t.card}, ${time(t.at)}, risk level ${t.score} out of 100. Why:`
  const reasons = es ? t.reasons : (t.reasonsEn ?? t.reasons)
  const truth = t.truth.fraud
    ? el('p', { class: 'truth fraud' }, `${es ? 'Resultado: era fraude.' : 'Outcome: it was fraud.'} ${scenarioName(t.truth.scenario ?? '')}.`)
    : el('p', { class: 'truth legit' }, es
        ? 'Resultado: era el cliente. Una persona lo confirma en segundos y la compra sigue.'
        : 'Outcome: it was the customer. A person confirms it in seconds and the purchase goes through.')
  return el(
    'li',
    { class: `case ${fresh ? 'enter ' : ''}${t.decision}` },
    el('h3', {}, what),
    el('p', {}, detail),
    el('ul', {}, ...reasons.map((r) => el('li', {}, r))),
    truth,
  )
}

function renderFeed(): void {
  $('feed').replaceChildren(...feedItems.map(feedRow))
}

function renderCases(fresh = false): void {
  $('no-cases').hidden = caseItems.length > 0
  $('cases').replaceChildren(...caseItems.map((t, i) => caseCard(t, fresh && i === 0)))
}

// ------------------------------------------------------------------ live stream

function onTx(t: LiveTx): void {
  stats.total += 1
  if (t.truth.fraud && t.decision !== 'approve') stats.fraudStoppedCrc += t.amountCrc
  last100.push(t.decision)
  if (last100.length > 100) last100.shift()
  renderHundred()
  renderSummary()
  feedItems.unshift(t)
  if (feedItems.length > 9) feedItems.pop()
  $('feed').prepend(feedRow(t))
  while ($('feed').children.length > 9) $('feed').lastElementChild?.remove()
  if (t.decision !== 'approve') {
    caseItems.unshift(t)
    if (caseItems.length > 4) caseItems.pop()
    renderCases(true)
  }
}

function renderStatus(): void {
  const chip = $('live')
  chip.classList.toggle('on', status === 'live')
  const label = chip.querySelector('.label')
  const words = w()
  const text = status === 'live' ? words.live : status === 'paused' ? words.paused : status === 'reconnecting' ? words.reconnecting : words.connecting
  if (label) label.textContent = text
}

function setStatus(s: typeof status): void {
  status = s
  renderStatus()
}

function connect(): void {
  source?.close()
  source = new EventSource(`/v1/stream?seed=${seed}&rate=${rate}`)
  source.addEventListener('open', () => setStatus('live'))
  source.addEventListener('tx', (e) => onTx(JSON.parse((e as MessageEvent<string>).data) as LiveTx))
  // Each stream lasts about 50 seconds (friendly to serverless hosting); then a new simulated day begins
  source.addEventListener('end', (e) => {
    seed = (JSON.parse((e as MessageEvent<string>).data) as { nextSeed: number }).nextSeed
    if (!paused) connect()
  })
  source.addEventListener('error', () => setStatus('reconnecting'))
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
function renderPause(): void {
  pauseBtn.textContent = paused ? w().resume : w().pause
  pauseBtn.setAttribute('aria-pressed', String(paused))
}
pauseBtn.addEventListener('click', () => {
  paused = !paused
  renderPause()
  if (paused) {
    source?.close()
    setStatus('paused')
  } else {
    seed += 1
    connect()
  }
})

// ------------------------------------------------------------------ static sections

function renderFx(): void {
  const box = $('fx')
  if (fx === null) box.textContent = w().fxLoading
  else if (fx === 'offline') box.textContent = w().fxOffline
  else {
    const value = `₡${fx.rate.toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    box.replaceChildren(w().fxToday, el('strong', {}, value), fx.source === 'hacienda' ? w().fxHacienda : w().fxFallback)
  }
}

async function loadExchangeRate(): Promise<void> {
  try {
    fx = (await (await fetch('/v1/exchange-rate')).json()) as { rate: number; source: string }
  } catch {
    fx = 'offline'
  }
  renderFx()
}

/** Widths are set through the CSSOM: the page's CSP forbids inline style attributes. */
function bar(fraction: number): HTMLElement {
  const b = el('b', fraction < 0.75 ? { class: 'low' } : {})
  requestAnimationFrame(() => {
    b.style.width = `${Math.round(fraction * 100)}%`
  })
  return b
}

function renderEvaluation(): void {
  const box = $('eval')
  const es = lang === 'es'
  if (evaluation === null) {
    box.replaceChildren(el('p', { class: 'muted' }, w().calculating))
    return
  }
  if (evaluation === 'error') {
    box.replaceChildren(el('p', { class: 'empty' }, es
      ? 'No se pudieron cargar los resultados. Recargue la página para intentarlo de nuevo.'
      : 'The results could not be loaded. Reload the page to try again.'))
    return
  }
  const ev = evaluation
  const fact = (big: string, small: string) => el('div', { class: 'fact' }, el('strong', {}, big), el('span', {}, small))
  const perThousand = ev.flagged.falsePositiveRate * 1000
  const attacks = el(
    'div',
    { class: 'attacks' },
    el('h3', {}, es ? 'Ataques detenidos, por tipo' : 'Attacks stopped, by type'),
    ...Object.entries(ev.byScenario).map(([key, s]) =>
      el(
        'div',
        { class: 'attack' },
        el('span', {}, scenarioName(key)),
        el('span', { class: 'track', role: 'img', 'aria-label': `${percent(s.attackRate)} ${es ? 'detenidos' : 'stopped'}` }, bar(s.attackRate)),
        el('em', {}, percent(s.attackRate)),
      ),
    ),
    el(
      'p',
      { class: 'muted' },
      es
        ? `Contando compra por compra, marca el ${percent(ev.flagged.recall)} de las fraudulentas: las primeras compras de un ataque se parecen mucho a las normales. ` +
            `Cada decisión tarda unos ${ev.latencyMicros.p50.toLocaleString('es-CR')} microsegundos.`
        : `Counting purchase by purchase, it flags ${percent(ev.flagged.recall)} of the fraudulent ones: the first purchases of an attack look a lot like normal ones. ` +
            `Each decision takes about ${ev.latencyMicros.p50.toLocaleString('en-US')} microseconds.`,
    ),
  )
  const under = perThousand < 1
  box.replaceChildren(
    fact(`${Math.round(ev.attacks.rate * 100)} ${es ? 'de' : 'out of'} 100`, es ? 'ataques se detienen antes de terminar' : 'attacks are stopped before they finish'),
    fact(percent(ev.money.rate), es ? 'del dinero que intentaron robar queda protegido' : 'of the money they tried to steal stays protected'),
    fact(`${Math.round(ev.flagged.precision * 10)} ${es ? 'de' : 'out of'} 10`, es ? 'alertas son fraude de verdad' : 'alerts are real fraud'),
    fact(
      `${under ? (es ? 'Menos de 1' : 'Fewer than 1') : num(perThousand)} ${es ? 'de' : 'in'} 1000`,
      es ? 'clientes honestos reciben una alerta por error' : 'honest customers get an alert by mistake',
    ),
    attacks,
  )
}

async function loadEvaluation(): Promise<void> {
  try {
    evaluation = (await (await fetch('/v1/evaluation')).json()) as Evaluation
  } catch {
    evaluation = 'error'
  }
  renderEvaluation()
}

function renderRules(): void {
  if (!rules) return
  const { review, block } = rules.thresholds
  $('thresholds').textContent = lang === 'es'
    ? `Cada señal suma puntos. Desde ${review} puntos la compra se aparta para que una persona la revise; desde ${block}, se bloquea de una vez.`
    : `Each signal adds points. From ${review} points the purchase is set aside for a person to review; from ${block}, it is blocked right away.`
  $('rules').replaceChildren(
    ...rules.rules.map((rule) =>
      el(
        'li',
        {},
        el('span', { class: 'icon' }, icon(rule.id)),
        el('div', {}, el('strong', {}, ruleTitle(rule.id)), el('span', {}, lang === 'es' ? rule.description : (rule.descriptionEn ?? rule.description))),
      ),
    ),
  )
}

async function loadRules(): Promise<void> {
  try {
    rules = (await (await fetch('/v1/rules')).json()) as typeof rules
    renderRules()
  } catch {
    /* the section keeps its heading; nothing else to show */
  }
}

// ------------------------------------------------------------------ language

const STATIC_KEYS = new Map<string, keyof Words>(
  (Object.keys(ES) as (keyof Words)[]).map((k) => [k, k]),
)
const word = (key: string | undefined): string | undefined => {
  const k = key ? STATIC_KEYS.get(key) : undefined
  return k ? new Map(Object.entries(w())).get(k) : undefined
}

function applyLanguage(): void {
  document.documentElement.lang = lang
  document.title = w().docTitle
  for (const node of document.querySelectorAll<HTMLElement>('[data-i18n]')) {
    const text = word(node.dataset.i18n)
    if (text) node.textContent = text
  }
  for (const node of document.querySelectorAll<HTMLElement>('[data-i18n-aria]')) {
    const text = word(node.dataset.i18nAria)
    if (text) node.setAttribute('aria-label', text)
  }
  for (const node of document.querySelectorAll<HTMLElement>('[data-i18n-title]')) {
    const text = word(node.dataset.i18nTitle)
    if (text) node.title = text
  }
  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-lang]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.lang === lang))
  }
  renderStatus()
  renderPause()
  renderFx()
  renderSummary()
  renderHundred()
  renderFeed()
  renderCases()
  renderEvaluation()
  renderRules()
}

for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-lang]')) {
  btn.addEventListener('click', () => {
    const next = btn.dataset.lang === 'en' ? 'en' : 'es'
    if (next === lang) return
    lang = next
    try {
      localStorage.setItem(LANG_KEY, lang)
    } catch {
      /* storage blocked: the choice lasts for this visit */
    }
    applyLanguage()
  })
}

applyLanguage()
void loadExchangeRate()
void loadEvaluation()
void loadRules()
connect()
