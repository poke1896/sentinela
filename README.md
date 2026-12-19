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
| Ataques detenidos (al menos una transacción del ataque marcada) | **100 %** (76 de 76) |
| Dinero en riesgo protegido | **91,7 %** |
| Precisión de las alertas (alertas que sí eran fraude) | **92,5 %** |
| Precisión de los bloqueos automáticos | **97,1 %** |
| Clientes legítimos con alerta por error | **0,1 %** |
| Tiempo por decisión (mediana / p99) | **≈ 3 µs / ≈ 12 µs** |

Con otras semillas (1, 7, 99; 30 000 transacciones) los ataques detenidos quedan entre 99 % y 100 %, la precisión
entre 90 % y 93 % y el dinero protegido entre 90 % y 94 %.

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
| `GET /v1/rules` | Reglas, umbrales y parámetros. |
| `GET /v1/exchange-rate` | Tipo de cambio en uso y su origen. |
| `GET /openapi.json` | Especificación OpenAPI 3.1 de toda la API. |
| `GET /health` | Estado, tarjetas en memoria, tipo de cambio y entregas de webhooks. |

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

- **Pruebas:** 59 pruebas con Vitest, cobertura mínima de 90 % y una **compuerta de calidad del modelo**: si una
  regla baja los ataques detenidos o sube las falsas alarmas, el build falla.
- **Código:** ESLint con `eslint-plugin-security` (cero advertencias), CodeQL y Semgrep (OWASP Top 10).
- **Secretos:** gitleaks sobre todo el historial.
- **Dependencias:** `npm audit`, firmas del registro npm, OSV-Scanner, Dependency Review y Dependabot con período de
  espera de 7 días.
- **Contenedor:** imagen distroless sin shell, usuario no-root y sistema de archivos de solo lectura. Trivy escanea
  la imagen y el Dockerfile; se genera un SBOM.
- **Ataque automatizado:** OWASP ZAP contra la app corriendo.
- **Publicación:** imagen en GHCR firmada con cosign (Sigstore, sin llaves guardadas) y con procedencia SLSA.

## Correr localmente

```bash
npm ci
npm run dev          # http://localhost:8080
npm test             # pruebas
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
