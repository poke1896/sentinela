# Sentinela

**Detección de fraude con tarjetas, en tiempo real y explicable.** Cada pago recibe un puntaje de riesgo en
microsegundos, y cada alerta dice *por qué* se detuvo, en español claro, para el analista y para el cliente.

[![CI](https://github.com/poke1896/sentinela/actions/workflows/ci.yml/badge.svg)](https://github.com/poke1896/sentinela/actions/workflows/ci.yml)
[![Security](https://github.com/poke1896/sentinela/actions/workflows/security.yml/badge.svg)](https://github.com/poke1896/sentinela/actions/workflows/security.yml)
[![Container](https://github.com/poke1896/sentinela/actions/workflows/container.yml/badge.svg)](https://github.com/poke1896/sentinela/actions/workflows/container.yml)

**Demo en vivo:** https://sentinela-cr.vercel.app (español / English)

![Consola de Sentinela: resumen en vivo](docs/screenshot.png)

| Detalle de una transacción bloqueada | Rendimiento del modelo |
|---|---|
| ![Detalle con desglose del puntaje por regla](docs/screenshot-detail.png) | ![Matriz de confusión y detección por ataque](docs/screenshot-performance.png) |

Incluye un simulador de un día de compras en Costa Rica (supermercados, sodas, gasolineras, cajeros, compras en
línea) con cinco tipos de ataque inyectados y etiquetados. Como se sabe cuáles compras son fraude, se puede
**medir** qué tan bien funciona el motor, y una regla que empeore los resultados rompe el pipeline.

> Todos los datos son simulados. No hay tarjetas reales ni datos personales.
>
> Autor: [Adrián Valverde Elizondo](https://pokedev-ops.pro/), ver más proyectos en mi portafolio.

## Resultados

20 000 transacciones simuladas, semilla 2026 (`npm run evaluate`):

| Métrica | Resultado |
|---|---|
| Ataques detenidos (al menos una transacción del ataque marcada) | **100 %** (75 de 75) |
| Dinero en riesgo protegido | **95,9 %** |
| Precisión de las alertas (alertas que sí eran fraude) | **84,6 %** |
| Precisión de los bloqueos automáticos | **93,0 %** |
| Clientes legítimos con alerta por error | **0,2 %** |
| Tiempo por decisión (mediana / p99) | **≈ 4 µs / ≈ 130 µs** |

Con otras semillas (1, 7, 99; 30 000 transacciones) los ataques detenidos quedan entre 99 % y 100 %, la precisión
entre 86 % y 87 % y el dinero protegido entre 95 % y 99 %. La precisión bajó desde 92 % al agregar al simulador
clientes legítimos difíciles (viajeros con teléfono nuevo, cambios de SIM recientes, transferencias normales) y las
dos reglas de toma de cuenta y cambio de SIM; es el costo honesto de medir contra ruido más realista.

**Lectura honesta:** contando transacción por transacción, el motor marca cerca del 70 % de las fraudulentas,
porque las primeras compras de un ataque se parecen a compras normales (es la razón de medir por ataque y por
dinero). Además, el simulador y las reglas los escribió la misma persona: con datos reales los números serían más
bajos. El valor del proyecto está en el método: reglas explicables, evaluación reproducible y una compuerta de
calidad en CI.

## Cómo decide

Cada regla suma puntos y deja una explicación. Desde **40** puntos la compra va a revisión humana; desde **70** se
bloquea.

| Regla | Qué detecta | Puntos |
|---|---|---|
| `velocity` | 4, 6 u 8+ transacciones de la misma tarjeta en 10 minutos | 40 / 60 / 75 |
| `amount_anomaly` | Monto muy superior al gasto típico de la tarjeta (puntaje z sobre el logaritmo del monto, algoritmo de Welford) | 25–45 |
| `impossible_travel` | Dos compras presenciales tan lejos y tan seguidas que no hay forma de viajar entre ellas (haversine; 250 km/h en trayectos cortos, 900 km/h en largos) | 50 |
| `card_testing` | Cobros menores a ₡1 000 para probar una tarjeta robada, y el cobro grande que sigue | 40 / 55 |
| `new_country` | Primer uso en un país nuevo (más fuerte si es compra grande en línea) | 20 / 30 |
| `night_cash` | Retiros o compras grandes entre medianoche y las 5 a. m., hora de Costa Rica (UTC-6) | 15 / 40 |
| `risky_merchant` | Categorías donde el dinero sale rápido: apuestas, cripto, envíos de dinero | 15 |
| `new_device` | Compra grande en línea desde un dispositivo nuevo | 15 |
| `structuring` | Fraccionamiento (AML): 3 o más pagos de la misma tarjeta en 24 horas, cada uno entre 80 % y 99,99 % de un umbral de reporte configurable (ilustrativo: USD 10 000, convertido con el tipo de cambio en uso); 4 o más bloquean | 60 / 75 |
| `account_takeover` | Toma de cuenta: dispositivo nuevo **y** lugar nuevo (país nuevo, o ciudad nueva a 300 km o más de la última compra presencial) dentro de 30 minutos, seguidos de un pago de ₡100 000 o más o de un comercio de riesgo. Con solo los dos primeros y un pago de ₡25 000 o más suma 45. **Reemplaza** los puntos de `new_device` y `new_country` (no se cuentan dos veces). | 45 / 70 |
| `sim_swap` | Cambio de SIM: el banco informa en `phoneChangedHoursAgo` que el teléfono o la SIM del cliente cambió hace 48 horas o menos, y ahora hay una transferencia (MCC 4829) o un pago de ₡100 000 o más; con dispositivo nuevo sube a 80. Sin el campo, la regla no hace nada. **Reemplaza** los puntos de `risky_merchant`. | 65 / 80 |

Calidad de las dos reglas nuevas (simulador, semilla 2026, 50 000 transacciones): `account_takeover` disparó 108
veces, 80 sobre fraude (precisión 74 %); `sim_swap` 64 veces, 41 sobre fraude (precisión 64 %). Los escenarios
etiquetados correspondientes se detienen en 96 % y 100 % de sus transacciones. La precisión es modesta a propósito:
el simulador incluye viajeros reales con teléfono nuevo y clientes que cambiaron su número, que estas señales no
pueden distinguir de un ataque salvo por el monto y el lugar; a lo sumo van a revisión, y solo se bloquean si
además hay un pago grande.

Decisiones de diseño:

- **El perfil solo aprende de compras aprobadas.** Si un pago en revisión enseñara al perfil, el atacante
  "normalizaría" su comportamiento (por ejemplo, la ubicación de una tarjeta clonada). Todos los intentos sí
  cuentan para la velocidad.
- **Memoria acotada:** los perfiles viven en un almacén LRU con tope (`MAX_CARDS`), así que nadie puede llenar la
  memoria mandando tarjetas inventadas. La interfaz `ProfileStore` permite cambiarlo por Redis sin tocar las reglas.
- **Sin datos de tarjeta:** el motor trabaja con un token (`cardId`), nunca con el número completo.

## Integraciones

### Tipo de cambio oficial (Ministerio de Hacienda)

Las compras en dólares se convierten a colones con el tipo de cambio de referencia que publica Hacienda
(`api.hacienda.go.cr/indicadores/tc/dolar`, pública y sin llave):

- se consulta al iniciar y se refresca cada hora, sin bloquear nunca una decisión;
- la respuesta se valida con un esquema y un rango razonable (un valor absurdo no se usa);
- si el servicio falla, se mantiene el último valor bueno o el de respaldo (`USD_CRC_FALLBACK`).

### Alertas por webhook

Con `ALERT_WEBHOOK_URL`, cada transacción bloqueada o en revisión se envía a otro sistema: gestión de casos del
banco, Slack o Teams (`ALERT_WEBHOOK_FORMAT=slack` manda un mensaje listo para leer).

- **Firmadas con HMAC-SHA256** (`x-sentinela-signature: sha256=…` sobre `timestamp.cuerpo`, el mismo esquema de
  Stripe y GitHub). El receptor verifica con `verify()` de `src/integrations/webhook.ts`, que compara en tiempo
  constante y rechaza mensajes de más de 5 minutos (repeticiones).
- Solo HTTPS, sin seguir redirecciones, con tiempo límite, 2 reintentos con espera exponencial y una cola con tope:
  un receptor lento nunca frena las autorizaciones.
- La tarjeta va enmascarada (`…1234`).

## API

```bash
curl -X POST https://<host>/v1/transactions \
  -H "content-type: application/json" -H "x-api-key: $API_KEY" \
  -d '{
    "id": "txn_001", "cardId": "tok_8f3a2c", "amount": 250, "currency": "USD",
    "timestamp": "2026-12-10T02:14:00-06:00", "channel": "ecommerce",
    "merchant": { "name": "Casa de cambio", "mcc": "6051" }, "country": "NG", "deviceId": "dev_91ab"
  }'
```

El campo opcional `phoneChangedHoursAgo` (número ≥ 0) es la señal propia del banco de cuántas horas pasaron desde
que el cliente cambió su número o su SIM; activa la regla `sim_swap`. Las rutas de escritura solo aceptan
`Content-Type: application/json` (cualquier otro tipo recibe 415).

```json
{
  "transactionId": "txn_001", "score": 15, "decision": "approve",
  "hits": [{ "rule": "risky_merchant", "points": 15, "reason": "Comercio de criptomonedas y cuasi-efectivo (MCC 6051)" }],
  "amountCrc": 111655
}
```

| Ruta | Para qué |
|---|---|
| `POST /v1/transactions` | Evalúa una transacción. Requiere `x-api-key` si hay `API_KEYS`; en producción queda cerrada hasta configurarlas. |
| `GET /v1/stream` | Simulación en vivo (Server-Sent Events) que usa el panel. Cada visitante tiene su propia red aislada. |
| `GET /v1/evaluation` | Precisión, alcance y detección por tipo de ataque sobre 20 000 transacciones etiquetadas. |
| `POST /v1/credit/score` | Puntaje de crédito explicable para un préstamo personal (ver abajo). Mismo límite de tasa que `/v1/transactions`; no guarda datos del solicitante. |
| `GET /v1/credit/scorecard` | La tarjeta de puntaje completa: rangos, puntos, escala, bandas y reglas de exclusión. |
| `POST /v1/auth/assess` | Puntúa un evento de inicio de sesión (ataques de identidad, ver abajo). Mismo límite de tasa y esquema estricto; no guarda nombres de cuenta en la bitácora. |
| `GET /v1/auth/rules` | Reglas de identidad con su táctica y técnica MITRE ATT&CK, umbrales y parámetros. |
| `GET /v1/auth/evaluation` | Precisión y detección por regla y por escenario sobre tráfico de acceso simulado y etiquetado. |
| `GET /v1/audit?limit=50` | Últimas entradas (máx. 200) de la bitácora a prueba de manipulación, la más nueva al final. |
| `GET /v1/audit/verify` | Recalcula la cadena de hashes en el servidor: `{ ok, checked, brokenAt }`. |
| `GET /v1/rules` | Reglas, umbrales y parámetros. |
| `GET /v1/exchange-rate` | Tipo de cambio en uso y su origen. |
| `GET /openapi.json` | Especificación OpenAPI 3.1 de toda la API. |
| `GET /health` | Estado, tarjetas en memoria, tipo de cambio y entregas de webhooks. |

## Detección de ataques de identidad (Active Directory / inicio de sesión)

![Vista Accesos](docs/screenshot-identity.png)

Módulo **defensivo** (equipo azul): lee eventos de autenticación que los propios sistemas del banco ya producen y suma
puntos de riesgo, con la misma lógica explicable y las mismas bandas que el motor de tarjetas (revisión desde 40,
bloqueo desde 70). No contiene herramientas que ataquen a terceros, ni código de explotación, ni recolección de
credenciales: todo corre contra esta instancia local, con datos simulados. **La detección es ilustrativa**: los
umbrales son un punto de partida para ajustar con datos propios, y no sustituyen un SIEM ni una prueba independiente.

`POST /v1/auth/assess` recibe `{ user, sourceIp, country, asn?, at?, outcome, mfa, newDevice, privileged, serviceAccount, authProtocol?, spnRequested? }`
(esquema estricto: una clave desconocida recibe 422) y devuelve `{ user, sourceIp, score, decision, hits, evaluatedAt }`.

| Regla | Comportamiento que detecta (técnica MITRE ATT&CK) | Puntos |
|---|---|---|
| `password_spray` | 5 o más cuentas distintas con fallos desde una misma dirección en 30 min (10 bloquean); o 15 / 30 desde una misma red (ASN). Rociado de contraseñas, credenciales | 45 / 75 |
| `brute_force` | 5 fallos en una cuenta en 10 min (10 bloquean). Adivinación de contraseñas | 40 / 70 |
| `mfa_fatigue` | Segundo factor aceptado tras 3 o más solicitudes rechazadas en 15 min (bloquea); o 5 sin aprobar (revisión). Bombardeo de solicitudes de segundo factor | 45 / 75 |
| `impossible_travel_login` | Dos accesos exitosos en países a 500 km o más, a más de 900 km/h implícitos (reutiliza `geo.ts`). Cuenta válida desde otro lugar | 60 / 75 |
| `kerberoasting_signal` | Una cuenta de usuario normal pide 5 o más tiquetes de servicio (SPN) por Kerberos en 10 min (10 bloquean). Kerberoasting | 55 / 75 |
| `ntlm_downgrade` | Cuenta privilegiada o de servicio con NTLM en lugar de Kerberos. Uso de material de autenticación alterno | 55 (éxito) / 35 |
| `new_country_privileged` | Cuenta privilegiada o de servicio desde un país nunca visto (con 3 accesos previos aprobados). Cuentas válidas | 55 |
| `service_account_interactive` | Cuenta de servicio con acceso interactivo exitoso desde un dispositivo nuevo. Cuentas válidas | 65 |

Como en el motor de tarjetas, el perfil solo aprende de accesos aprobados, y la memoria es acotada (LRU). Cada decisión
de revisión o bloqueo se agrega a la bitácora con un sujeto opaco (hash con clave del nombre de cuenta): ni el nombre ni la
dirección quedan registrados. La vista **Accesos** (`#/identity`) permite probar escenarios (rociado, Kerberoasting, viaje
imposible, acceso legítimo) y muestra la tabla de tácticas MITRE ATT&CK vigiladas.

Calidad medida sobre tráfico simulado (semilla 2026, `GET /v1/auth/evaluation`): 90 ataques inyectados (ocho
comportamientos) y ruido legítimo (errores de tecleo, un segundo factor rechazado por error, viajes reales, una oficina
detrás de una sola dirección, un administrador de viaje, una cuenta de servicio heredada con NTLM). Se detuvieron 81
de 90 ataques (90 %), con precisión de alertas de 95 % y 0,5 % de falsas alarmas. Los ataques lentos (por debajo del
umbral a propósito) se escapan, y `ntlm_downgrade` tiene la menor precisión (62 %) por la cuenta heredada: es el costo
honesto de medir contra ruido realista, y el simulador y las reglas los escribió la misma persona.

## Puntaje de crédito

Tarjeta de puntos clásica (ilustrativa, no calibrada con datos reales de una cartera) para un préstamo personal en
Costa Rica. **Más puntos = más riesgo**, igual que en el motor antifraude. Ocho características (relación
deuda-ingreso, peor atraso en 24 meses, consultas de crédito, uso de tarjetas, antigüedad laboral, tipo de empleo,
edad, préstamos activos); cada una suma los puntos de su rango y la respuesta explica el desglose y las 3 razones
principales (estilo "acción adversa").

- Cuota con amortización francesa: `cuota = P·r / (1 − (1 + r)^−n)`, con `r = tasa anual / 12 / 100`.
- `DTI = (cuota + otras deudas mensuales) / ingreso mensual`.
- Probabilidad de incumplimiento con escala de log-odds: `ln(odds) = ln(BASE_ODDS) + (puntos − BASE_POINTS) · ln(2) / PDO` y
  `PD = odds / (1 + odds)`. Con `BASE_POINTS = 100` ↔ PD 2 % (`BASE_ODDS = 0,02 / 0,98`) y `PDO = 40`: cada 40 puntos
  duplican las probabilidades de incumplimiento.
- Exclusiones (se revisan primero): atraso de más de 90 días o DTI mayor a 60 % rechazan la solicitud.
- Bandas configurables sobre la PD: menos de 5 % aprobar, de 5 % a 15 % revisar, más de 15 % rechazar.

La respuesta incluye una `reference` aleatoria; es lo único que se guarda en la bitácora junto con la decisión y los
puntos (ni ingresos ni identidad).

## Bitácora a prueba de manipulación

Cada decisión de revisión o bloqueo de una transacción y cada decisión de crédito se anota en una cadena de hashes en
memoria (últimas 2 000 entradas). Entrada: `{ seq, at, kind, subject, decision, score, prevHash, hash }`, con

```
hash = sha256_hex( prevHash + "|" + JSON_canónico(entrada sin "hash") )
```

El JSON canónico ordena las llaves de cada objeto (orden por unidades de código UTF-16), no deja espacios y usa el
formato de `JSON.stringify` para los valores; la función es `canonicalJson` en `src/security/audit.ts`, así que un
navegador puede recalcular los hashes. La primera entrada encadena con 64 ceros; al descartar entradas viejas,
`anchor` pasa a ser el `prevHash` de la más antigua que se conserva y la cadena restante sigue verificándose.
Cambiar, borrar o reordenar cualquier entrada rompe la verificación en esa posición. Límite: quien controle todo el
proceso puede reescribir la cadena completa; para más garantías hay que publicar el último hash en un almacén externo.

## Consola del analista

Una consola de operaciones antifraude, como la que usaría un equipo de riesgo en un banco:

- **Resumen:** indicadores en vivo con minigráficos (transacciones, tasa de aprobación, casos abiertos, monto
  bloqueado, latencia mediana), volumen por decisión, distribución del puntaje con los umbrales 40/70, reglas más
  activadas y alertas recientes.
- **Transacciones:** tabla densa con filtros por decisión y canal y búsqueda por tarjeta o comercio. Cada fila abre
  un **panel de detalle**: desglose del puntaje regla por regla con su explicación, perfil de la tarjeta *antes* de
  la compra (gasto típico, países, dispositivos, última ciudad), datos técnicos y la verdad del simulador.
- **Cola de revisión:** casos en revisión ordenados por riesgo y antigüedad; el analista confirma fraude o marca
  como legítima, y se mide cuánto coincide con la verdad.
- **Reglas** con activaciones de la sesión y precisión medida, **Rendimiento** (matriz de confusión, detección por
  tipo de ataque, histograma legítimas vs. fraude) y **API** con ejemplos `curl` listos para copiar.
- **Bilingüe** (español / English), **modo oscuro**, adaptable a celular, navegación con teclado, contraste AA y
  "reducir movimiento".
- **Sin terceros:** TypeScript sin framework, gráficos SVG propios, fuentes IBM Plex servidas por la misma app y
  una política CSP estricta (sin estilos ni scripts en línea).

## Seguridad y cadena de suministro

Cada pull request pasa por:

- **Pruebas:** 92 pruebas con Vitest (incluida la batería del pentest propio), cobertura mínima de 90 % y una **compuerta de calidad del modelo**: si una
  regla baja los ataques detenidos o sube las falsas alarmas, el build falla.
- **Código:** ESLint con `eslint-plugin-security` (cero advertencias), CodeQL y Semgrep (OWASP Top 10).
- **Secretos:** gitleaks sobre todo el historial.
- **Dependencias:** `npm audit`, firmas del registro npm, OSV-Scanner, Dependency Review y Dependabot con período de
  espera de 7 días.
- **Contenedor:** imagen distroless sin shell, usuario no-root y sistema de archivos de solo lectura. Trivy escanea
  la imagen y el Dockerfile; se genera un SBOM.
- **Ataque automatizado:** OWASP ZAP contra la app corriendo, y el pentest propio (ver abajo).
- **Publicación:** imagen en GHCR firmada con cosign (Sigstore, sin llaves guardadas) y con procedencia SLSA.

## Pruebas de seguridad ofensiva (pentest propio)

`scripts/pentest.ts` es una autoevaluación de **este mismo sistema**: levanta la app en memoria en `127.0.0.1` con un
puerto al azar y le lanza una batería de ataques automatizados. Solo toca esa instancia local (el tipo de cambio se
sustituye por un valor fijo, así que no sale ninguna solicitud a internet). No es una herramienta para atacar a
terceros y no reemplaza una prueba de penetración independiente.

```bash
npm run pentest      # imprime la tabla y regenera docs/pentest-report.md y docs/pentest-report.json
```

Cubre, con categoría OWASP API Top 10 2023 / Top 10 2021 en cada prueba: inyección (SQL, NoSQL, scripts, plantillas,
recorrido de rutas, `__proto__` y `constructor.prototype`) en todos los campos de texto, asignación masiva, confusión
de tipos y desbordes, límite de tamaño (413), tipo de contenido (415) y JSON mal formado, límite de tasa (429),
manipulación de métodos HTTP, esquemas estrictos (claves desconocidas rechazadas), el endpoint de identidad (inyección en cuenta y dirección, asignación masiva de `decision`/`score`, límites, ausencia de datos personales en la bitácora), cabeceras de seguridad en todas las rutas (incluida `Cache-Control: no-store` por defecto en la API), CORS con un origen ajeno, tope de flujos SSE
(503), detección de manipulación de la bitácora y ausencia de trazas internas en los errores. El informe generado se
incluye en el repositorio ([`docs/pentest-report.md`](docs/pentest-report.md)) y un resumen aparece en la vista
Seguridad. El mismo ataque corre dentro de `npm test`, así que cualquier FALLA rompe el build.

Hallazgos reales de la primera ejecución, ya corregidos: (1) las rutas de escritura aceptaban cualquier
`Content-Type` (ahora 415 si no es JSON); (2) el límite de tasa usaba como cubeta cualquier `x-api-key` enviada, así
que rotar claves inventadas lo esquivaba (ahora solo una clave configurada tiene cubeta propia; el resto comparte la
de su IP).

## Correr localmente

```bash
npm ci
npm run dev          # http://localhost:8080
npm test             # pruebas
npm run pentest      # autoevaluación de seguridad ofensiva (instancia local)
npm run evaluate     # reporte de detección (semilla y cantidad opcionales: -- 7 30000)
```

Con Docker:

```bash
docker build -t sentinela .
docker run -p 8080:8080 --read-only --cap-drop ALL -e API_KEYS="$(openssl rand -hex 24)" sentinela
```

Variables en [`.env.example`](.env.example).

## Estructura

```
src/engine/        motor: reglas, perfil por tarjeta, estadística (Welford), geografía
src/identity/      detección de ataques de identidad: perfiles, reglas, umbrales, motor
src/credit/        tarjeta de puntaje de crédito (puntos, PD, bandas)
src/security/      bitácora de auditoría con cadena de hashes
scripts/pentest.ts batería de ataques contra la instancia local (genera docs/pentest-report.md)
src/sim/           simulador etiquetado de Costa Rica y evaluación
src/integrations/  tipo de cambio de Hacienda y webhooks firmados
src/app.ts         API (Hono), seguridad HTTP, SSE
web/               consola (TypeScript sin framework, módulos empaquetados con esbuild)
src/openapi.ts     especificación OpenAPI 3.1
api/index.ts       entrada para Vercel
```

## Próximos pasos

- `ProfileStore` en Redis para varias instancias.
- Guardar las resoluciones del analista en el servidor y usarlas para recalibrar los pesos de las reglas.
- Un modelo de aprendizaje automático junto a las reglas, comparado con la misma evaluación.

---

## Licencia

Código publicado para lectura y evaluación. **Todos los derechos reservados**: no se permite usarlo, copiarlo ni
desplegarlo sin autorización escrita (ver [LICENSE](LICENSE)). Para licencias comerciales o pilotos, escríbame desde
mi portafolio.

Hecho por **Adrián Valverde Elizondo**. Más proyectos en mi portafolio: [pokedev-ops.pro](https://pokedev-ops.pro/).
