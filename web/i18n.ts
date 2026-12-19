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
  // credit and security views
  nav_credit: ['Crédito', 'Credit'],
  nav_security: ['Seguridad', 'Security'],
  sub_credit: ['Tarjeta de puntaje de crédito explicable (ilustrativa)', 'Explainable credit scorecard (illustrative)'],
  sub_security: ['Bitácora a prueba de manipulación y controles activos', 'Tamper-evident audit log and active controls'],
  creditIntro: ['Complete la solicitud o elija un perfil: el modelo suma puntos por característica, los convierte en probabilidad de incumplimiento (PD) y decide. No se guarda ningún dato personal.', 'Fill in the application or pick a profile: the model adds points per characteristic, converts them to a probability of default (PD) and decides. No personal data is stored.'],
  applicant: ['Solicitante', 'Applicant'],
  presets: ['Perfiles de ejemplo', 'Example profiles'],
  presetSolid: ['Perfil sólido', 'Solid profile'],
  presetEdge: ['En el límite', 'Borderline'],
  presetRisk: ['Alto riesgo', 'High risk'],
  fAge: ['Edad', 'Age'],
  fIncome: ['Ingreso mensual (₡)', 'Monthly income (₡)'],
  fEmployment: ['Tipo de empleo', 'Employment type'],
  fMonthsJob: ['Meses en el empleo actual', 'Months in current job'],
  fOtherDebt: ['Otras deudas mensuales (₡)', 'Other monthly debt payments (₡)'],
  fDelinq: ['Peor atraso en 24 meses', 'Worst delinquency in 24 months'],
  fInquiries: ['Consultas de crédito en 6 meses', 'Credit inquiries in 6 months'],
  fLoans: ['Préstamos activos', 'Active loans'],
  fUtil: ['Uso de tarjetas (% del límite)', 'Card utilisation (% of limit)'],
  fAmount: ['Monto solicitado (₡)', 'Requested amount (₡)'],
  fTerm: ['Plazo (meses)', 'Term (months)'],
  fRate: ['Tasa anual (%)', 'Annual rate (%)'],
  empSalaried: ['Asalariado', 'Salaried'],
  empSelf: ['Independiente', 'Self-employed'],
  empPensioner: ['Pensionado', 'Pensioner'],
  empInformal: ['Informal', 'Informal'],
  delNone: ['Sin atrasos', 'No delinquency'],
  del1: ['1 a 30 días', '1 to 30 days'],
  del2: ['31 a 60 días', '31 to 60 days'],
  del3: ['61 a 90 días', '61 to 90 days'],
  del4: ['Más de 90 días', 'Over 90 days'],
  calculate: ['Calcular', 'Calculate'],
  calculating: ['Calculando…', 'Calculating…'],
  creditEmpty: ['Elija un perfil de ejemplo o complete el formulario y pulse Calcular.', 'Pick an example profile or fill in the form and press Calculate.'],
  creditError: ['No se pudo calcular: revise los datos.', 'Could not calculate: please check the inputs.'],
  creditNetError: ['No se pudo contactar el servicio.', 'The service could not be reached.'],
  resultTitle: ['Resultado', 'Result'],
  reference: ['Referencia', 'Reference'],
  dApprove: ['Aprobar', 'Approve'],
  dReview: ['Revisar', 'Review'],
  dDecline: ['Rechazar', 'Decline'],
  rProb: ['Probabilidad de incumplimiento', 'Probability of default'],
  rPoints: ['Puntos totales', 'Total points'],
  rPayment: ['Cuota mensual', 'Monthly payment'],
  rDti: ['Deuda-ingreso (DTI)', 'Debt-to-income (DTI)'],
  gaugeAria: ['Medidor de la probabilidad de incumplimiento con límites en {a} y {b}', 'Probability of default gauge with limits at {a} and {b}'],
  bdTitle: ['Desglose por característica', 'Breakdown by characteristic'],
  colCharacteristic: ['Característica', 'Characteristic'],
  colBin: ['Tramo', 'Bin'],
  whyTitle: ['Por qué', 'Why'],
  whyNone: ['Ninguna característica suma puntos de riesgo.', 'No characteristic adds risk points.'],
  knockoutTitle: ['Regla de exclusión', 'Knockout rule'],
  stepsTitle: ['Paso a paso', 'Step by step'],
  stepsNote: ['Los números son los de este cálculo', 'The numbers are from this calculation'],
  stepsEmpty: ['Calcule una solicitud para ver aquí la matemática completa con sus números.', 'Calculate an application to see the full math here with its numbers.'],
  step1: ['1. Cuota mensual (amortización francesa)', '1. Monthly payment (French amortisation)'],
  step2: ['2. Relación deuda-ingreso', '2. Debt-to-income ratio'],
  step3: ['3. Puntos por característica', '3. Points per characteristic'],
  step4: ['4. Puntos a log-odds', '4. Points to log-odds'],
  step5: ['5. Log-odds a probabilidad', '5. Log-odds to probability'],
  step6: ['6. Banda y decisión', '6. Band and decision'],
  where: ['donde', 'where'],
  stepBandApprove: ['PD < {a}: aprobar', 'PD < {a}: approve'],
  stepBandReview: ['{a} ≤ PD ≤ {b}: revisar', '{a} ≤ PD ≤ {b}: review'],
  stepBandDecline: ['PD > {b}: rechazar', 'PD > {b}: decline'],
  stepKnockout: ['Una regla de exclusión se aplica antes y fuerza el rechazo.', 'A knockout rule applies first and forces a decline.'],
  stepResult: ['Resultado', 'Result'],
  theoryTitle: ['De dónde salen los puntos', 'Where the points come from'],
  theory1: ['Un modelo logístico estima la probabilidad de incumplimiento (PD) a partir de las características x del solicitante:', 'A logistic model estimates the probability of default (PD) from the applicant’s characteristics x:'],
  theory2: ['Una tarjeta de puntaje reescala ese modelo para que cada tramo de cada característica tenga puntos fijos que se suman. Para el tramo i de una característica:', 'A scorecard rescales that model so each bin of each characteristic has fixed points that simply add up. For bin i of a characteristic:'],
  theory3: ['donde WOE = ln(% buenos / % malos) del tramo, n es el número de características y Factor = PDO / ln 2 (los puntos que duplican las probabilidades).', 'where WOE = ln(% good / % bad) of the bin, n is the number of characteristics and Factor = PDO / ln 2 (the points that double the odds).'],
  theory4: ['En Sentinela los puntos de cada tramo son ilustrativos: no se ajustaron con datos reales de préstamos. Un banco ajustaría β y los WOE con su propio historial de clientes y validaría el modelo antes de usarlo.', 'In Sentinela the points of each bin are illustrative: they were not fitted on real loan data. A bank would fit β and the WOE on its own customer history and validate the model before using it.'],
  scorecardTitle: ['Tarjeta de puntaje completa', 'Full scorecard'],
  scorecardNote: ['Más puntos = más riesgo. Los tramos del cálculo actual se resaltan.', 'More points = more risk. The bins of the current calculation are highlighted.'],
  scorecardFailed: ['No se pudo cargar la tarjeta de puntaje.', 'The scorecard could not be loaded.'],
  secIntro: ['Cada decisión de revisión, bloqueo o crédito se encadena con un hash SHA-256 al registro anterior. Cambiar un registro rompe su hash y el de todos los siguientes. Aquí puede comprobarlo en su navegador.', 'Every review, block or credit decision is chained by a SHA-256 hash to the previous record. Changing one record breaks its hash and that of every record after it. You can check it here in your browser.'],
  auditTitle: ['Bitácora a prueba de manipulación', 'Tamper-evident audit log'],
  auditNote: ['Registros más recientes primero', 'Newest records first'],
  chainOk: ['Cadena íntegra · {n} registros', 'Chain intact · {n} records'],
  chainBroken: ['Cadena rota en #{seq}', 'Chain broken at #{seq}'],
  chainUnknown: ['Verificando cadena…', 'Verifying chain…'],
  verifyBrowser: ['Verificar en su navegador', 'Verify in your browser'],
  simulate: ['Simular manipulación', 'Simulate tampering'],
  restore: ['Restaurar', 'Restore'],
  simulateNeeds: ['Se necesitan al menos 5 registros para simular.', 'At least 5 records are needed to simulate.'],
  localOk: ['Verificado en su navegador con SHA-256: {n} registros coinciden.', 'Verified in your browser with SHA-256: {n} records match.'],
  localBroken: ['Verificado en su navegador: la cadena se rompe en el registro #{seq}.', 'Verified in your browser: the chain breaks at record #{seq}.'],
  localNoCrypto: ['Este navegador no ofrece crypto.subtle (se requiere HTTPS o localhost).', 'This browser does not offer crypto.subtle (HTTPS or localhost required).'],
  tamperExplain: ['Se cambió la decisión del registro #{seq} de «{from}» a «{to}» solo en este navegador (nada se envía). Cambiar un registro rompe su hash y el de todos los siguientes.', 'The decision of record #{seq} was changed from “{from}” to “{to}” in this browser only (nothing is sent). Changing a record breaks its hash and that of every record after it.'],
  colSeq: ['N.º', 'No.'],
  colKind: ['Tipo', 'Type'],
  colSubject: ['Sujeto', 'Subject'],
  colHash: ['Hash', 'Hash'],
  colStatus: ['Estado', 'Status'],
  kindTx: ['Transacción', 'Transaction'],
  kindCredit: ['Crédito', 'Credit'],
  kindAuth: ['Acceso', 'Sign-in'],
  // identity view (Accesos)
  nav_identity: ['Accesos', 'Sign-ins'],
  sub_identity: ['Detección de ataques de identidad (Active Directory / inicio de sesión)', 'Identity attack detection (Active Directory / sign-in)'],
  idIntro: ['Cada intento de inicio de sesión recibe puntos de riesgo según comportamientos de ataque conocidos. Elija un escenario o complete un evento: todo se evalúa contra esta instancia local, con datos simulados y direcciones de documentación. Detección ilustrativa, no sustituye un SIEM.', 'Every sign-in attempt gets risk points from known attack behaviours. Pick a scenario or fill in an event: everything is scored against this local instance, with simulated data and documentation addresses. Illustrative detection, not a replacement for a SIEM.'],
  idEventTitle: ['Evento de acceso', 'Sign-in event'],
  idResultTitle: ['Resultado', 'Result'],
  idMitreTitle: ['Tácticas MITRE ATT&CK que se vigilan', 'MITRE ATT&CK tactics being watched'],
  idMitreNote: ['Cada regla se relaciona con una táctica y una técnica. Precisión y detección medidas en tráfico simulado etiquetado.', 'Each rule maps to a tactic and a technique. Precision and detection measured on labelled simulated traffic.'],
  idPresetSpray: ['Password spray', 'Password spray'],
  idPresetKerb: ['Kerberoasting', 'Kerberoasting'],
  idPresetTravel: ['Viaje imposible', 'Impossible travel'],
  idPresetLegit: ['Inicio legítimo', 'Legitimate sign-in'],
  idDescSpray: ['12 cuentas distintas fallan desde una misma dirección en un par de minutos.', '12 different accounts fail from one address within a couple of minutes.'],
  idDescKerb: ['Una cuenta normal pide 8 tiquetes de servicio por Kerberos en segundos.', 'A normal account requests 8 Kerberos service tickets within seconds.'],
  idDescTravel: ['Inicio de sesión en Costa Rica y, 30 minutos después, otro desde Rusia.', 'A sign-in in Costa Rica and, 30 minutes later, another from Russia.'],
  idDescLegit: ['Un inicio normal con segundo factor aprobado desde el país habitual.', 'A normal sign-in with an approved second factor from the usual country.'],
  idEvaluate: ['Evaluar evento', 'Score event'],
  idFormLabel: ['evento manual', 'manual event'],
  idFormHint: ['Cada evento aprende un poco de su cuenta y de su origen en memoria; los escenarios usan nombres y direcciones nuevos en cada clic. Para ver un patrón (como un ataque de rociado) use los escenarios, que envían varios eventos.', 'Each event teaches the in-memory profile of its account and source a little; scenarios use fresh names and addresses on every click. To see a pattern (such as spraying) use the scenarios, which send several events.'],
  idFUser: ['Cuenta', 'Account'],
  idFIp: ['Dirección de origen', 'Source address'],
  idFCountry: ['País de origen', 'Source country'],
  idFOutcome: ['Resultado', 'Outcome'],
  idFMfa: ['Segundo factor', 'Second factor'],
  idFProto: ['Protocolo', 'Protocol'],
  idOk: ['Exitoso', 'Success'],
  idFail: ['Fallido', 'Failure'],
  idMfaNone: ['Sin segundo factor', 'No second factor'],
  idMfaPassed: ['Aprobado', 'Passed'],
  idMfaFailed: ['Rechazado o ignorado', 'Denied or ignored'],
  idProtoAny: ['No indicado', 'Not stated'],
  idCNewDevice: ['Dispositivo nuevo', 'New device'],
  idCPrivileged: ['Cuenta privilegiada', 'Privileged account'],
  idCService: ['Cuenta de servicio', 'Service account'],
  idCSpn: ['Pidió tiquete de servicio (SPN)', 'Requested a service ticket (SPN)'],
  idEmpty: ['Elija un escenario o complete el evento y pulse Evaluar.', 'Pick a scenario or fill in the event and press Score.'],
  idError: ['No se pudo evaluar: revise los datos.', 'Could not score: please check the inputs.'],
  idNetError: ['No se pudo contactar el servicio.', 'The service could not be reached.'],
  idScore: ['Puntos de riesgo', 'Risk points'],
  idWhy: ['Por qué', 'Why'],
  idNoHits: ['Ninguna regla se activó: el acceso se ve normal.', 'No rule fired: the sign-in looks normal.'],
  idColRule: ['Regla y motivo', 'Rule and reason'],
  idColTechnique: ['Técnica MITRE ATT&CK', 'MITRE ATT&CK technique'],
  idColTactic: ['Táctica', 'Tactic'],
  idColRecall: ['Ataques detectados', 'Attacks detected'],
  idSeqNone: ['Se enviaron {n} eventos del escenario «{label}»; ninguno llegó a revisión. Se muestra el último.', '{n} events of the “{label}” scenario were sent; none reached review. The last one is shown.'],
  idSeqAlert: ['Se enviaron {n} eventos del escenario «{label}»; el evento {k} fue el primero en generar alerta. Se muestra el último.', '{n} events of the “{label}” scenario were sent; event {k} was the first to raise an alert. The last one is shown.'],
  idCatalogFailed: ['No se pudo cargar el catálogo de reglas.', 'The rule catalogue could not be loaded.'],
  idEvalNote: ['En {total} ataques simulados se detuvieron {stopped}; precisión de las alertas {precision} y {fp} de falsas alarmas sobre eventos legítimos.', 'Of {total} simulated attacks, {stopped} were stopped; alert precision {precision} and {fp} false alarms on legitimate events.'],
  idIllustrative: ['Ilustrativo: los umbrales son un punto de partida para ajustar con datos propios; no es una afirmación de cobertura ni de cumplimiento.', 'Illustrative: thresholds are a starting point to tune with your own data; not a claim of coverage or compliance.'],
  rowOk: ['Íntegro', 'Intact'],
  rowBadHash: ['Hash no coincide', 'Hash mismatch'],
  rowBadChain: ['Cadena rota', 'Chain broken'],
  auditEmpty: ['La bitácora está vacía: el flujo en vivo no escribe en ella. Genere registros de ejemplo con solicitudes reales a la API.', 'The log is empty: the live stream does not write to it. Generate sample records with real API calls.'],
  genSamples: ['Generar registros de ejemplo', 'Generate sample records'],
  genBusy: ['Generando…', 'Generating…'],
  auditFailed: ['No se pudo cargar la bitácora.', 'The audit log could not be loaded.'],
  auditShown: ['Mostrando los últimos {n}.', 'Showing the latest {n}.'],
  controlsTitle: ['Controles activos', 'Active controls'],
  controlsNote: ['Los que existen hoy en el código y en CI', 'What exists today in the code and CI'],
  ctlRuntime: ['En ejecución', 'At runtime'],
  ctlCi: ['En integración continua', 'In continuous integration'],
  ctl1: ['Política de seguridad de contenido (CSP) estricta: sin scripts ni estilos en línea, sin solicitudes externas', 'Strict Content Security Policy: no inline scripts or styles, no external requests'],
  ctl2: ['Cabeceras de seguridad: HSTS, frame-ancestors none, referrer no-referrer, CORP same-origin', 'Security headers: HSTS, frame-ancestors none, no-referrer, CORP same-origin'],
  ctl3: ['Límite de tasa de 600 solicitudes por minuto por cliente', 'Rate limit of 600 requests per minute per client'],
  ctl4: ['Límite de tamaño del cuerpo: 16 KiB', 'Body size limit: 16 KiB'],
  ctl5: ['Validación de entrada con zod en cada ruta de escritura', 'Input validation with zod on every write route'],
  ctl6: ['Sin datos personales en la bitácora: solo tarjeta tokenizada o referencia aleatoria', 'No personal data in the audit log: only a tokenised card or a random reference'],
  ctl7: ['Clave de API con comparación en tiempo constante (obligatoria en producción)', 'API key with constant-time comparison (required in production)'],
  ctl8: ['Bitácora con cadena de hashes SHA-256 verificable por cualquiera', 'SHA-256 hash-chained audit log that anyone can verify'],
  ctl9: ['Solo se acepta JSON en las rutas de escritura (415 para formularios de otros sitios)', 'Only JSON is accepted on write routes (415 for other sites’ forms)'],
  ctci7: ['Pentest propio automático (npm run pentest) en cada ejecución de las pruebas', 'Automated self-pentest (npm run pentest) on every test run'],
  ctci1: ['CodeQL: análisis estático (security-extended)', 'CodeQL: static analysis (security-extended)'],
  ctci2: ['Semgrep: reglas OWASP y Node', 'Semgrep: OWASP and Node rules'],
  ctci3: ['gitleaks: secretos en todo el historial', 'gitleaks: secrets across the full history'],
  ctci4: ['Trivy: imagen del contenedor y configuración del Dockerfile', 'Trivy: container image and Dockerfile configuration'],
  ctci5: ['OSV-Scanner y npm audit: dependencias vulnerables', 'OSV-Scanner and npm audit: vulnerable dependencies'],
  ctci6: ['OpenSSF Scorecard, SBOM (SPDX) y DAST con OWASP ZAP', 'OpenSSF Scorecard, SBOM (SPDX) and OWASP ZAP DAST'],
  // live API check
  liveTitle: ['Prueba en vivo de esta API', 'Live test of this API'],
  liveNote: ['Su navegador llama a esta misma API y muestra lo que realmente recibió.', 'Your browser calls this very API and shows what it actually received.'],
  liveRun: ['Ejecutar prueba', 'Run test'],
  liveRerun: ['Repetir prueba', 'Run again'],
  liveBusy: ['Probando…', 'Testing…'],
  liveIdle: ['Pulse «Ejecutar prueba»: se hacen cuatro llamadas reales (una a /health, una solicitud de crédito inválida, un cuerpo demasiado grande y un tipo de contenido incorrecto).', 'Press “Run test”: four real calls are made (one to /health, an invalid credit request, an oversized body and a wrong content type).'],
  liveSummary: ['{ok} de {n} comprobaciones correctas', '{ok} of {n} checks passed'],
  liveRate: ['No se prueban los límites de tasa desde el navegador. Configurados: 600 solicitudes por minuto por cliente en puntuación y crédito; 30 aperturas de flujo por minuto y 40 flujos simultáneos.', 'Rate limits are not tested from the browser. Configured: 600 requests per minute per client on scoring and credit; 30 stream openings per minute and 40 concurrent streams.'],
  liveFailed: ['No se pudo completar la prueba (¿sin conexión?).', 'The test could not complete (offline?).'],
  liveSkipped: ['Omitida', 'Skipped'],
  lvCsp: ['Content-Security-Policy', 'Content-Security-Policy'],
  lvCspWhy: ['Detiene XSS: el navegador no ejecuta scripts inyectados ni carga recursos externos.', 'Stops XSS: the browser will not run injected scripts or load external resources.'],
  lvNosniff: ['X-Content-Type-Options', 'X-Content-Type-Options'],
  lvNosniffWhy: ['Detiene el MIME sniffing: un archivo no puede hacerse pasar por script.', 'Stops MIME sniffing: a file cannot pass itself off as a script.'],
  lvReferrer: ['Referrer-Policy', 'Referrer-Policy'],
  lvReferrerWhy: ['Evita filtrar direcciones internas a otros sitios mediante la cabecera Referer.', 'Avoids leaking internal addresses to other sites through the Referer header.'],
  lvFrame: ['Protección contra marcos', 'Frame protection'],
  lvFrameWhy: ['Detiene el clickjacking: otro sitio no puede incrustar esta página en un marco invisible.', 'Stops clickjacking: another site cannot embed this page in an invisible frame.'],
  lvHsts: ['Strict-Transport-Security', 'Strict-Transport-Security'],
  lvHstsWhy: ['Obliga a usar HTTPS y evita la degradación a HTTP. Solo aplica con HTTPS.', 'Forces HTTPS and prevents downgrade to HTTP. Only applies over HTTPS.'],
  lvHstsHttp: ['Esta página se abrió por HTTP; la cabecera solo se evalúa con HTTPS.', 'This page was opened over HTTP; the header is only evaluated over HTTPS.'],
  lvInput: ['Validación de entrada', 'Input validation'],
  lvInputWhy: ['Detiene datos malformados e inyección: una solicitud de crédito inválida se rechaza con 400 y la lista de errores.', 'Stops malformed data and injection: an invalid credit request is rejected with 400 and the list of issues.'],
  lvInputDetail: ['Respuesta {status} con {n} errores de validación', 'Response {status} with {n} validation issues'],
  lvSize: ['Límite de tamaño del cuerpo', 'Body size limit'],
  lvSizeWhy: ['Detiene el agotamiento de recursos: un cuerpo de más de 16 KiB se corta con 413.', 'Stops resource exhaustion: a body over 16 KiB is cut off with 413.'],
  lvSizeDetail: ['Se envió un cuerpo de 17 KiB; respuesta {status}', 'A 17 KiB body was sent; response {status}'],
  lvType: ['Solo JSON', 'JSON only'],
  lvTypeWhy: ['Detiene envíos desde formularios de otros sitios (text/plain): se rechazan con 415 antes de procesarse.', 'Stops posts from other sites’ forms (text/plain): they are rejected with 415 before processing.'],
  lvTypeDetail: ['Se envió text/plain; respuesta {status}', 'text/plain was sent; response {status}'],
  lvHeaderDetail: ['Recibida: {v}', 'Received: {v}'],
  lvMissing: ['No recibida', 'Not received'],
  // threat map
  threatTitle: ['Mapa de amenazas', 'Threat map'],
  threatNote: ['Qué ataque detecta cada una de las 11 reglas y cuántos puntos suma', 'Which attack each of the 11 rules detects and how many points it adds'],
  colThreat: ['Ataque que detecta', 'Attack it detects'],
  // pentest card
  ptTitle: ['Pentest automático', 'Automated pentest'],
  ptNote: ['Autoevaluación de este mismo sistema, local y autorizada', 'Self-assessment of this very system, local and authorised'],
  ptSummary: ['{passed} de {total} pruebas superadas', '{passed} of {total} tests passed'],
  ptFailed: ['{n} fallidas', '{n} failed'],
  ptDate: ['Última ejecución registrada: {date}', 'Last recorded run: {date}'],
  ptHow: ['Se ejecuta con «npm run pentest» contra una instancia local en memoria (nada sale a internet) y genera docs/pentest-report.md. Cubre inyección, asignación masiva, límites de tamaño y de tasa, manipulación de métodos HTTP, cabeceras, CORS, fugas de errores, control de flujos y manipulación de la bitácora. No sustituye una prueba de penetración independiente.', 'It runs with “npm run pentest” against a local in-memory instance (nothing leaves the machine) and generates docs/pentest-report.md. It covers injection, mass assignment, size and rate limits, HTTP method tampering, headers, CORS, error leakage, stream limits and audit-log tampering. It does not replace an independent penetration test.'],
  ptNone: ['Todavía no hay un informe incluido en esta versión. Ejecute «npm run pentest» y recompile.', 'There is no report bundled in this build yet. Run “npm run pentest” and rebuild.'],
  ptCategory: ['Categoría OWASP', 'OWASP category'],
  ptPassed: ['Superadas', 'Passed'],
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
  { velocity: 'Velocidad de transacciones', amount_anomaly: 'Monto atípico', impossible_travel: 'Viaje imposible', card_testing: 'Prueba de tarjeta', new_country: 'País nuevo', night_cash: 'Efectivo nocturno', risky_merchant: 'Comercio de riesgo', new_device: 'Dispositivo nuevo', structuring: 'Fraccionamiento (estructuración)', account_takeover: 'Toma de cuenta', sim_swap: 'Cambio de SIM (SIM swap)' },
  { velocity: 'Transaction velocity', amount_anomaly: 'Atypical amount', impossible_travel: 'Impossible travel', card_testing: 'Card testing', new_country: 'New country', night_cash: 'Night-time cash', risky_merchant: 'Risky merchant', new_device: 'New device', structuring: 'Structuring (smurfing)', account_takeover: 'Account takeover', sim_swap: 'SIM swap' },
)
export const authRuleTitle = pick(
  { password_spray: 'Rociado de contraseñas', brute_force: 'Fuerza bruta sobre una cuenta', mfa_fatigue: 'Fatiga de segundo factor', impossible_travel_login: 'Acceso desde un viaje imposible', kerberoasting_signal: 'Señal de Kerberoasting', ntlm_downgrade: 'Degradación a NTLM', new_country_privileged: 'País nuevo en cuenta privilegiada', service_account_interactive: 'Cuenta de servicio en uso interactivo' },
  { password_spray: 'Password spraying', brute_force: 'Brute force on one account', mfa_fatigue: 'MFA fatigue', impossible_travel_login: 'Impossible-travel sign-in', kerberoasting_signal: 'Kerberoasting signal', ntlm_downgrade: 'NTLM downgrade', new_country_privileged: 'New country on a privileged account', service_account_interactive: 'Service account used interactively' },
)
export const threatName = pick(
  {
    velocity: 'Compras en ráfaga con una tarjeta robada',
    amount_anomaly: 'Retiro rápido de fondos con un monto fuera de lo normal',
    impossible_travel: 'Tarjeta clonada usada lejos del titular',
    card_testing: 'Prueba de tarjetas robadas con cobros pequeños (card testing)',
    new_country: 'Uso de la tarjeta en el extranjero por un tercero',
    night_cash: 'Retiro en cajero de madrugada tras un robo',
    risky_merchant: 'Salida rápida del dinero por apuestas, cripto o envíos',
    new_device: 'Compra en línea con datos robados desde un dispositivo desconocido',
    structuring: 'Fraccionamiento de pagos para evitar un umbral de reporte (lavado)',
    account_takeover: 'Toma de cuenta: otra persona controla el acceso del cliente',
    sim_swap: 'Cambio de SIM para interceptar códigos de un solo uso',
  },
  {
    velocity: 'Burst of purchases with a stolen card',
    amount_anomaly: 'Fast cash-out with an abnormal amount',
    impossible_travel: 'Cloned card used far from the owner',
    card_testing: 'Testing stolen cards with small charges (card testing)',
    new_country: 'Card used abroad by a third party',
    night_cash: 'Night-time ATM withdrawal after a theft',
    risky_merchant: 'Quick exit of funds through gambling, crypto or transfers',
    new_device: 'Online purchase with stolen data from an unknown device',
    structuring: 'Splitting payments to avoid a reporting threshold (laundering)',
    account_takeover: 'Account takeover: someone else controls the customer’s access',
    sim_swap: 'SIM swap to intercept one-time codes',
  },
)
export const scenarioName = pick(
  { card_testing: 'Prueba de tarjeta con cobros pequeños', account_takeover: 'Toma de cuenta: dispositivo y país nuevos con compras grandes', cloned_card: 'Tarjeta clonada usada en otra ciudad', stolen_card_spree: 'Tarjeta robada con compras seguidas', night_atm: 'Retiros grandes de madrugada en cajero', structuring: 'Fraccionamiento: pagos justo bajo el umbral de reporte', sim_swap: 'Cambio de SIM, dispositivo nuevo y transferencia nocturna' },
  { card_testing: 'Card testing with small charges', account_takeover: 'Account takeover: new device and country with big purchases', cloned_card: 'Cloned card used in another city', stolen_card_spree: 'Stolen card spree', night_atm: 'Large night-time ATM withdrawals', structuring: 'Structuring: payments just under the reporting threshold', sim_swap: 'SIM swap, new device and a night-time transfer' },
)
/** Points each rule can add (mirrors the engine's rule definitions, display only). */
export const RULE_POINTS = new Map<string, string>(
  Object.entries({ velocity: '40 – 75', amount_anomaly: '25 – 45', impossible_travel: '50', card_testing: '40 – 55', new_country: '20 – 30', night_cash: '15 – 40', risky_merchant: '15', new_device: '15', structuring: '60 – 75', account_takeover: '45 / 70', sim_swap: '65 / 80' }),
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
