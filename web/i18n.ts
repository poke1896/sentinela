import type { Channel, Decision, Lang } from './types.js'

type Entry = readonly [es: string, en: string]

const D = {
  // shell
  docTitle: ['Sentinela | Consola de detección de fraude con tarjetas', 'Sentinela | Card fraud detection console'],
  skip: ['Saltar al contenido', 'Skip to content'],
  navLabel: ['Navegación principal', 'Main navigation'],
  openMenu: ['Abrir menú', 'Open menu'],
  closeMenu: ['Cerrar menú', 'Close menu'],
  env: ['Entorno', 'Environment'],
  envValue: ['Demo · datos simulados', 'Demo · simulated data'],
  by: ['Desarrollado por', 'Built by'],
  source: ['Código en GitHub', 'Source on GitHub'],
  nav_overview: ['Resumen', 'Overview'],
  nav_transactions: ['Transacciones', 'Transactions'],
  nav_queue: ['Cola de revisión', 'Review queue'],
  nav_rules: ['Reglas', 'Rules'],
  nav_performance: ['Rendimiento', 'Model performance'],
  nav_api: ['API', 'API'],
  // topbar
  speed: ['Velocidad de la simulación', 'Simulation speed'],
  pause: ['Pausar', 'Pause'],
  resume: ['Continuar', 'Resume'],
  language: ['Idioma', 'Language'],
  themeToLight: ['Cambiar a tema claro', 'Switch to light theme'],
  themeToDark: ['Cambiar a tema oscuro', 'Switch to dark theme'],
  connecting: ['Conectando', 'Connecting'],
  live: ['En vivo', 'Live'],
  reconnecting: ['Reconectando', 'Reconnecting'],
  paused: ['En pausa', 'Paused'],
  fxLoading: ['Tipo de cambio…', 'Exchange rate…'],
  fxHacienda: ['Tipo de cambio de venta publicado por el Ministerio de Hacienda. Las compras en dólares se convierten con este valor.', 'Selling exchange rate published by the Costa Rican Ministry of Finance. Dollar purchases are converted with it.'],
  fxFallback: ['Valor de respaldo: no se pudo consultar a Hacienda. Las compras en dólares se convierten con este valor.', 'Fallback value: the Ministry of Finance could not be reached. Dollar purchases are converted with it.'],
  fxOffline: ['Tipo de cambio no disponible', 'Exchange rate unavailable'],
  // subtitles
  sub_overview: ['Actividad de la sesión en vivo', 'Live session activity'],
  sub_transactions: ['Últimas 500 transacciones evaluadas', 'Latest 500 scored transactions'],
  sub_queue: ['Casos que requieren decisión de un analista', 'Cases awaiting an analyst decision'],
  sub_rules: ['Motor de reglas explicable', 'Explainable rules engine'],
  sub_performance: ['Evaluación sobre datos simulados etiquetados', 'Evaluation on labelled simulated data'],
  sub_api: ['Referencia de la API', 'API reference'],
  // decisions and channels
  approve: ['Aprobada', 'Approved'],
  review: ['Revisión', 'Review'],
  block: ['Bloqueada', 'Blocked'],
  allDecisions: ['Todas las decisiones', 'All decisions'],
  allChannels: ['Todos los canales', 'All channels'],
  pos: ['Presencial', 'In person'],
  atm: ['Cajero', 'ATM'],
  ecommerce: ['En línea', 'Online'],
  // kpis
  kpiProcessed: ['Transacciones procesadas', 'Transactions processed'],
  kpiApproval: ['Tasa de aprobación', 'Approval rate'],
  kpiOpen: ['Casos en revisión', 'Open review cases'],
  kpiBlocked: ['Monto bloqueado', 'Amount blocked'],
  kpiLatency: ['Latencia mediana', 'Median latency'],
  kpiLatencyUnit: ['µs por decisión', 'µs per decision'],
  kpiSession: ['en esta sesión', 'this session'],
  kpiOpenNote: ['pendientes de resolver', 'awaiting resolution'],
  // overview
  volumeTitle: ['Volumen por decisión', 'Volume by decision'],
  volumeNote: ['Cubetas de 5 s, últimos 3 min', '5 s buckets, last 3 min'],
  volumeAria: ['Gráfico de columnas apiladas: transacciones por decisión cada 5 segundos', 'Stacked column chart: transactions by decision every 5 seconds'],
  now: ['ahora', 'now'],
  scoreHistTitle: ['Distribución del puntaje de riesgo', 'Risk score distribution'],
  scoreHistNote: ['Sesión actual, escala logarítmica', 'Current session, logarithmic scale'],
  scoreHistAria: ['Histograma del puntaje de riesgo con umbrales de revisión y bloqueo', 'Risk score histogram with review and block thresholds'],
  thrReview: ['Revisión', 'Review'],
  thrBlock: ['Bloqueo', 'Block'],
  topRulesTitle: ['Reglas más activadas', 'Most triggered rules'],
  topRulesNote: ['Sesión actual', 'Current session'],
  noRuleHits: ['Aún no se activa ninguna regla.', 'No rule has fired yet.'],
  alertsTitle: ['Alertas recientes', 'Recent alerts'],
  alertsNote: ['Últimas 6 en revisión o bloqueo', 'Latest 6 in review or blocked'],
  noAlerts: ['Sin alertas todavía.', 'No alerts yet.'],
  waiting: ['Esperando transacciones…', 'Waiting for transactions…'],
  // tables
  colTime: ['Hora', 'Time'],
  colId: ['ID', 'ID'],
  colCard: ['Tarjeta', 'Card'],
  colMerchant: ['Comercio', 'Merchant'],
  colChannel: ['Canal', 'Channel'],
  colLocation: ['Ubicación', 'Location'],
  colAmount: ['Monto', 'Amount'],
  colScore: ['Puntaje', 'Score'],
  colDecision: ['Decisión', 'Decision'],
  colAge: ['Antigüedad', 'Age'],
  colActions: ['Acciones', 'Actions'],
  colRule: ['Regla', 'Rule'],
  colDescription: ['Descripción', 'Description'],
  colPoints: ['Puntos', 'Points'],
  colHits: ['Activaciones', 'Triggers'],
  colPrecision: ['Precisión', 'Precision'],
  colScenario: ['Escenario de ataque', 'Attack scenario'],
  colAttacks: ['Ataques', 'Attacks'],
  colStopped: ['Detenidos', 'Stopped'],
  colRate: ['Tasa', 'Rate'],
  colResolution: ['Resolución', 'Resolution'],
  colTruth: ['Simulador', 'Simulator'],
  filterDecision: ['Filtrar por decisión', 'Filter by decision'],
  filterChannel: ['Filtrar por canal', 'Filter by channel'],
  search: ['Buscar tarjeta o comercio', 'Search card or merchant'],
  searchPlaceholder: ['Tarjeta o comercio', 'Card or merchant'],
  pausedHint: ['Flujo en pausa: no entran transacciones nuevas.', 'Stream paused: no new transactions are coming in.'],
  noMatches: ['Ninguna transacción coincide con los filtros.', 'No transactions match the filters.'],
  shown: ['mostradas', 'shown'],
  online: ['En línea', 'Online'],
  // drawer
  details: ['Detalle de la transacción', 'Transaction details'],
  close: ['Cerrar', 'Close'],
  riskScore: ['Puntaje de riesgo', 'Risk score'],
  breakdown: ['Desglose del puntaje', 'Score breakdown'],
  noRulesFired: ['Ninguna regla se activó: la transacción está dentro del comportamiento habitual.', 'No rule fired: the transaction is within normal behaviour.'],
  cappedAt100: ['La suma de reglas supera 100; el puntaje se limita a 100.', 'The rules add up to more than 100; the score is capped at 100.'],
  cardProfile: ['Perfil de la tarjeta antes de la compra', 'Card profile before this purchase'],
  profPrior: ['Compras previas', 'Previous purchases'],
  profTypical: ['Gasto típico', 'Typical spend'],
  profCountries: ['Países conocidos', 'Known countries'],
  profDevices: ['Dispositivos conocidos', 'Known devices'],
  profLastCity: ['Última ciudad', 'Last city'],
  none: ['Ninguno', 'None'],
  technical: ['Datos técnicos', 'Technical data'],
  techId: ['ID de transacción', 'Transaction ID'],
  techAt: ['Fecha y hora', 'Date and time'],
  techOriginal: ['Monto original', 'Original amount'],
  techConverted: ['Equivalente en colones', 'Colón equivalent'],
  techLatency: ['Latencia de la decisión', 'Decision latency'],
  truthTitle: ['Verdad del simulador', 'Simulator ground truth'],
  truthFraud: ['Fraude', 'Fraud'],
  truthLegit: ['Legítima', 'Legitimate'],
  analystActions: ['Decisión del analista', 'Analyst decision'],
  confirmFraud: ['Confirmar fraude', 'Confirm fraud'],
  markLegit: ['Marcar como legítima', 'Mark as legitimate'],
  resolvedAsFraud: ['Resuelto: fraude confirmado', 'Resolved: fraud confirmed'],
  resolvedAsLegit: ['Resuelto: marcada como legítima', 'Resolved: marked legitimate'],
  localOnly: ['El estado se guarda solo en este navegador.', 'This state is only kept in this browser.'],
  agreeYes: ['Coincide con la verdad del simulador.', 'Matches the simulator ground truth.'],
  agreeNo: ['No coincide con la verdad del simulador.', 'Does not match the simulator ground truth.'],
  // queue
  tabOpen: ['Abiertos', 'Open'],
  tabResolved: ['Resueltos', 'Resolved'],
  qResolved: ['Casos resueltos', 'Cases resolved'],
  qAgree: ['Coincidencia con la verdad', 'Agreement with ground truth'],
  qAgreeNote: ['decisiones que coinciden con el simulador', 'decisions matching the simulator'],
  qOpenNote: ['en cola, ordenados por puntaje', 'queued, sorted by score'],
  qEmptyOpen: ['No hay casos abiertos. Las transacciones en revisión aparecerán aquí.', 'No open cases. Transactions sent to review will appear here.'],
  qEmptyResolved: ['Aún no se ha resuelto ningún caso.', 'No case has been resolved yet.'],
  fraud: ['Fraude', 'Fraud'],
  legit: ['Legítima', 'Legitimate'],
  confirmShort: ['Fraude', 'Fraud'],
  legitShort: ['Legítima', 'Legit'],
  // rules
  rulesIntro: ['Cada regla suma puntos al puntaje de riesgo (0 a 100). El puntaje total decide la acción.', 'Each rule adds points to the risk score (0 to 100). The total score decides the action.'],
  thresholdsLine: ['Aprobada por debajo de {review}; en revisión desde {review}; bloqueada desde {block}.', 'Approved below {review}; sent to review from {review}; blocked from {block}.'],
  rulesFailed: ['No se pudieron cargar las reglas.', 'Rules could not be loaded.'],
  loading: ['Cargando…', 'Loading…'],
  precisionNote: ['Precisión: de las veces que la regla se activó en la evaluación, proporción que fue fraude real.', 'Precision: of the times the rule fired in the evaluation, the share that was real fraud.'],
  // performance
  perfFailed: ['No se pudo cargar la evaluación.', 'The evaluation could not be loaded.'],
  perfIntro: ['Se reproduce un flujo simulado y etiquetado ({n} transacciones, {f} fraudes) y se compara cada decisión con la verdad.', 'A labelled simulated stream ({n} transactions, {f} frauds) is replayed and every decision is compared with the ground truth.'],
  mAttacks: ['Ataques detenidos', 'Attacks stopped'],
  mAttacksNote: ['{s} de {t} ataques con al menos una transacción marcada', '{s} of {t} attacks with at least one flagged transaction'],
  mMoney: ['Dinero protegido', 'Money protected'],
  mMoneyNote: ['{p} del monto fraudulento', '{p} of fraudulent value'],
  mAlertPrecision: ['Precisión de alertas', 'Alert precision'],
  mAlertPrecisionNote: ['de lo marcado era fraude', 'of flagged items were fraud'],
  mBlockPrecision: ['Precisión de bloqueos', 'Block precision'],
  mBlockPrecisionNote: ['de lo bloqueado era fraude', 'of blocked items were fraud'],
  mFalse: ['Falsas alarmas', 'False alarms'],
  mFalseNote: ['{p} de las legítimas', '{p} of legitimate transactions'],
  mLatency: ['Latencia p50 / p99', 'Latency p50 / p99'],
  mLatencyNote: ['µs por decisión', 'µs per decision'],
  confusionTitle: ['Matriz de confusión (alertas)', 'Confusion matrix (alerts)'],
  confusionNote: ['Positivo = en revisión o bloqueada', 'Positive = review or blocked'],
  cmPredFlag: ['Marcada', 'Flagged'],
  cmPredOk: ['Aprobada', 'Approved'],
  cmActFraud: ['Fraude real', 'Actual fraud'],
  cmActLegit: ['Legítima real', 'Actual legitimate'],
  cmTp: ['Verdaderos positivos', 'True positives'],
  cmFn: ['Falsos negativos', 'False negatives'],
  cmFp: ['Falsos positivos', 'False positives'],
  cmTn: ['Verdaderos negativos', 'True negatives'],
  scenarioTitle: ['Detección por escenario de ataque', 'Detection by attack scenario'],
  evalHistTitle: ['Puntaje: legítimas frente a fraude', 'Score: legitimate vs. fraud'],
  evalHistNote: ['Escala logarítmica, cubetas de 5 puntos', 'Logarithmic scale, 5-point buckets'],
  evalHistAria: ['Histograma de puntaje de transacciones legítimas y fraudulentas', 'Score histogram of legitimate and fraudulent transactions'],
  legitLabel: ['Legítimas', 'Legitimate'],
  fraudLabel: ['Fraude', 'Fraud'],
  honestyTitle: ['Cómo leer estas cifras', 'How to read these figures'],
  honesty: [
    'Los datos los genera un simulador y las reglas fueron escritas por el mismo autor, así que estas cifras describen un escenario controlado y no el desempeño esperado en producción. Por ataque se detiene la gran mayoría; por transacción individual la cobertura ronda el {recall}, porque las primeras compras de un ataque suelen parecer normales. El valor de la evaluación es poder medir cada cambio de reglas contra una verdad conocida.',
    'The data comes from a simulator and the rules were written by the same author, so these figures describe a controlled scenario and not expected production performance. Per attack the large majority is stopped; per individual transaction coverage is around {recall}, because the first purchases of an attack often look normal. The value of the evaluation is being able to measure every rule change against a known ground truth.',
  ],
  // api
  apiIntro: ['Las rutas de lectura son públicas. Evaluar transacciones requiere clave en producción (cabecera x-api-key).', 'Read routes are public. Scoring transactions requires a key in production (x-api-key header).'],
  apiSpec: ['Descargar OpenAPI 3.1', 'Download OpenAPI 3.1'],
  request: ['Solicitud', 'Request'],
  response: ['Respuesta', 'Response'],
  copy: ['Copiar', 'Copy'],
  copied: ['Copiado', 'Copied'],
  copyFailed: ['No se pudo copiar', 'Copy failed'],
  epScore: ['Evalúa una transacción y devuelve puntaje, decisión y las reglas que se activaron.', 'Scores one transaction and returns the score, decision and the rules that fired.'],
  epRules: ['Catálogo de reglas, umbrales y parámetros del motor.', 'Rule catalogue, thresholds and engine parameters.'],
  epEval: ['Evaluación sobre un flujo simulado etiquetado: matrices de confusión, precisión por regla y distribución de puntajes.', 'Evaluation on a labelled simulated stream: confusion matrices, per-rule precision and score distribution.'],
  epFx: ['Tipo de cambio USD a CRC vigente (Ministerio de Hacienda, con respaldo).', 'Current USD to CRC rate (Ministry of Finance, with fallback).'],
  epStream: ['Red de tarjetas simulada evaluada en tiempo real (Server-Sent Events). Eventos tx y end.', 'Simulated card network scored in real time (Server-Sent Events). Events tx and end.'],
  epHealth: ['Estado del servicio y estadísticas básicas.', 'Service status and basic stats.'],
} as const satisfies Record<string, Entry>

export type Key = keyof typeof D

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
export const getLang = (): Lang => lang
export function setLang(next: Lang): void {
  lang = next
  try {
    localStorage.setItem(LANG_KEY, lang)
  } catch {
    /* storage blocked */
  }
  document.documentElement.lang = lang
}

const entries = new Map<string, Entry>(Object.entries(D))
export function t(key: Key, vars?: Record<string, string | number>): string {
  const e = entries.get(key)
  let s = e ? (lang === 'es' ? e[0] : e[1]) : key
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v))
  return s
}
export const tDyn = (key: string): string => (entries.has(key) ? t(key as Key) : key)

const pick = (es: Record<string, string>, en: Record<string, string>) => {
  const maps = { es: new Map(Object.entries(es)), en: new Map(Object.entries(en)) }
  return (k: string): string => (lang === 'es' ? maps.es : maps.en).get(k) ?? k
}

export const ruleTitle = pick(
  { velocity: 'Velocidad de transacciones', amount_anomaly: 'Monto atípico', impossible_travel: 'Viaje imposible', card_testing: 'Prueba de tarjeta', new_country: 'País nuevo', night_cash: 'Efectivo nocturno', risky_merchant: 'Comercio de riesgo', new_device: 'Dispositivo nuevo' },
  { velocity: 'Transaction velocity', amount_anomaly: 'Atypical amount', impossible_travel: 'Impossible travel', card_testing: 'Card testing', new_country: 'New country', night_cash: 'Night-time cash', risky_merchant: 'Risky merchant', new_device: 'New device' },
)
export const scenarioName = pick(
  { card_testing: 'Prueba de tarjeta con cobros pequeños', account_takeover: 'Toma de cuenta con compras en línea', cloned_card: 'Tarjeta clonada usada en otra ciudad', stolen_card_spree: 'Tarjeta robada con compras seguidas', night_atm: 'Retiros grandes de madrugada en cajero' },
  { card_testing: 'Card testing with small charges', account_takeover: 'Account takeover with online purchases', cloned_card: 'Cloned card used in another city', stolen_card_spree: 'Stolen card spree', night_atm: 'Large night-time ATM withdrawals' },
)
/** Points each rule can add (mirrors the engine's rule definitions, display only). */
export const RULE_POINTS = new Map<string, string>(
  Object.entries({ velocity: '40 – 75', amount_anomaly: '25 – 45', impossible_travel: '50', card_testing: '40 – 55', new_country: '20 – 30', night_cash: '15 – 40', risky_merchant: '15', new_device: '15' }),
)
const countryPick = pick(
  { CR: 'Costa Rica', US: 'Estados Unidos', PA: 'Panamá', NI: 'Nicaragua', MX: 'México', CO: 'Colombia', NG: 'Nigeria', RO: 'Rumania', VN: 'Vietnam', BR: 'Brasil', RU: 'Rusia', CN: 'China' },
  { CR: 'Costa Rica', US: 'United States', PA: 'Panama', NI: 'Nicaragua', MX: 'Mexico', CO: 'Colombia', NG: 'Nigeria', RO: 'Romania', VN: 'Vietnam', BR: 'Brazil', RU: 'Russia', CN: 'China' },
)
export const countryName = (code: string): string => countryPick(code)
const MERCHANT_EN = new Map<string, string>(
  Object.entries({
    Supermercado: 'Supermarket', 'Soda y restaurante': 'Diner and restaurant', Gasolinera: 'Gas station', Farmacia: 'Pharmacy',
    'Tienda de ropa': 'Clothing store', Ferretería: 'Hardware store', 'Transporte por aplicación': 'Ride-hailing', 'Servicios públicos': 'Utilities',
    'Streaming y suscripciones': 'Streaming and subscriptions', 'Tienda en línea': 'Online store', 'Cajero automático': 'ATM',
    'Tienda de electrónica': 'Electronics store', 'Casa de cambio cripto': 'Crypto exchange', 'Envío de dinero': 'Money transfer',
    'Apuestas en línea': 'Online betting', 'Ventas directas': 'Direct sales', 'Tienda digital': 'Digital store',
  }),
)
export const merchantName = (name: string): string => (lang === 'es' ? name : (MERCHANT_EN.get(name) ?? name))

export const decisionLabel = (d: Decision): string => t(d)
export const channelLabel = (c: Channel): string => t(c)

// ------------------------------------------------------------------ formatters

export const locale = (): string => (lang === 'es' ? 'es-CR' : 'en-US')
export const num = (n: number): string => Math.round(n).toLocaleString(locale())
export const decimal = (n: number, digits = 1): string => n.toLocaleString(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits })
export const colones = (n: number): string => `₡${num(n)}`
export const percent = (x: number, digits = 1): string => `${(x * 100).toLocaleString(locale(), { maximumFractionDigits: digits })}${lang === 'es' ? ' %' : '%'}`
export const clock = (iso: string): string =>
  new Date(iso).toLocaleTimeString(locale(), { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'America/Costa_Rica' })
export const dateTime = (iso: string): string =>
  new Date(iso).toLocaleString(locale(), { hour12: false, dateStyle: 'medium', timeStyle: 'medium', timeZone: 'America/Costa_Rica' })

export function compactCrc(n: number): string {
  if (n >= 1_000_000) return `₡${decimal(n / 1_000_000, 1)} M`
  if (n >= 10_000) return `₡${decimal(n / 1_000, 0)} mil`
  return colones(n)
}

export function age(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return `${s} s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m} min`
  return `${Math.floor(m / 60)} h ${m % 60} min`
}

export function where(city: string | null, country: string, channel: Channel): string {
  if (channel === 'ecommerce') return `${t('online')} · ${countryName(country)}`
  return city ? `${city}, ${country}` : countryName(country)
}

export const reasonsOf = (tx: { reasons: string[]; reasonsEn: string[] }): string[] => (lang === 'es' ? tx.reasons : tx.reasonsEn)
