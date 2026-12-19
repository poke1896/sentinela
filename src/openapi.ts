/** Hand-written OpenAPI 3.1 description of the public API. */

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` })
const json = (schema: object) => ({ 'application/json': { schema } })
const errorResponse = (description: string) => ({ description, content: json(ref('Error')) })

const decision = { type: 'string', enum: ['approve', 'review', 'block'] }
const ruleId = {
  type: 'string',
  enum: ['velocity', 'amount_anomaly', 'impossible_travel', 'card_testing', 'new_country', 'night_cash', 'risky_merchant', 'new_device'],
}

export const openApiSpec = {
  openapi: '3.1.0',
  info: {
    title: 'Sentinela API',
    version: '0.1.0',
    description: 'Real-time, explainable card fraud scoring for Costa Rica.',
  },
  paths: {
    '/v1/transactions': {
      post: {
        summary: 'Score one card transaction',
        security: [{ ApiKey: [] }],
        requestBody: { required: true, content: json(ref('Transaction')) },
        responses: {
          '200': { description: 'Assessment', content: json(ref('Assessment')) },
          '401': errorResponse('Missing or invalid API key'),
          '413': errorResponse('Payload too large (limit 16 KiB)'),
          '422': errorResponse('Invalid transaction'),
          '429': errorResponse('Rate limit exceeded'),
        },
      },
    },
    '/v1/evaluation': {
      get: {
        summary: 'Offline evaluation against labelled simulated data',
        responses: { '200': { description: 'Evaluation', content: json(ref('Evaluation')) } },
      },
    },
    '/v1/rules': {
      get: {
        summary: 'Rules, thresholds and parameters',
        responses: { '200': { description: 'Rule catalogue', content: json({ type: 'object' }) } },
      },
    },
    '/v1/exchange-rate': {
      get: {
        summary: 'Current USD to CRC exchange rate',
        responses: { '200': { description: 'Exchange rate', content: json({ type: 'object' }) } },
      },
    },
    '/v1/stream': {
      get: {
        summary: 'Live simulated card network scored in real time (Server-Sent Events)',
        description: 'Emits `tx` events (see StreamTx) and a final `end` event with `{ nextSeed }`.',
        parameters: [
          { name: 'seed', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 1_000_000 } },
          { name: 'rate', in: 'query', description: 'Transactions per second', schema: { type: 'integer', minimum: 1, maximum: 20 } },
        ],
        responses: {
          '200': { description: 'Event stream; each `tx` event carries a StreamTx JSON payload', content: { 'text/event-stream': { schema: ref('StreamTx') } } },
          '429': errorResponse('Rate limit exceeded'),
          '503': errorResponse('Too many concurrent streams'),
        },
      },
    },
    '/health': {
      get: {
        summary: 'Liveness and basic stats',
        responses: { '200': { description: 'Health', content: json({ type: 'object' }) } },
      },
    },
  },
  components: {
    securitySchemes: {
      ApiKey: { type: 'apiKey', in: 'header', name: 'x-api-key', description: 'Required when API_KEYS is configured (mandatory in production).' },
    },
    schemas: {
      Error: { type: 'object', required: ['error'], properties: { error: { type: 'string' } } },
      Transaction: {
        type: 'object',
        required: ['id', 'cardId', 'amount', 'currency', 'timestamp', 'channel', 'merchant', 'country'],
        properties: {
          id: { type: 'string', minLength: 1, maxLength: 64 },
          cardId: { type: 'string', pattern: '^[A-Za-z0-9_-]{4,64}$' },
          amount: { type: 'number', exclusiveMinimum: 0, maximum: 1_000_000_000 },
          currency: { type: 'string', enum: ['CRC', 'USD'] },
          timestamp: { type: 'string', format: 'date-time' },
          channel: { type: 'string', enum: ['pos', 'atm', 'ecommerce'] },
          merchant: {
            type: 'object',
            required: ['name', 'mcc'],
            properties: { name: { type: 'string', minLength: 1, maxLength: 120 }, mcc: { type: 'string', pattern: '^\\d{4}$' } },
          },
          country: { type: 'string', pattern: '^[A-Z]{2}$' },
          location: {
            type: 'object',
            required: ['lat', 'lon'],
            properties: {
              lat: { type: 'number', minimum: -90, maximum: 90 },
              lon: { type: 'number', minimum: -180, maximum: 180 },
              city: { type: 'string', maxLength: 80 },
            },
          },
          deviceId: { type: 'string', maxLength: 128 },
        },
      },
      RuleHit: {
        type: 'object',
        required: ['rule', 'points', 'reason', 'reasonEn'],
        properties: { rule: ruleId, points: { type: 'integer' }, reason: { type: 'string' }, reasonEn: { type: 'string' } },
      },
      Assessment: {
        type: 'object',
        required: ['transactionId', 'cardId', 'score', 'decision', 'hits', 'amountCrc', 'evaluatedAt'],
        properties: {
          transactionId: { type: 'string' },
          cardId: { type: 'string' },
          score: { type: 'integer', minimum: 0, maximum: 100 },
          decision,
          hits: { type: 'array', items: ref('RuleHit') },
          amountCrc: { type: 'number' },
          evaluatedAt: { type: 'string', format: 'date-time' },
        },
      },
      Evaluation: {
        type: 'object',
        description: 'Confusion matrices, per-scenario recall, per-rule precision and score distribution.',
        properties: {
          seed: { type: 'integer' },
          transactions: { type: 'integer' },
          frauds: { type: 'integer' },
          byRule: {
            type: 'object',
            additionalProperties: {
              type: 'object',
              properties: { hits: { type: 'integer' }, hitsOnFraud: { type: 'integer' }, precision: { type: 'number' } },
            },
          },
          scoreHistogram: {
            type: 'array',
            minItems: 20,
            maxItems: 20,
            items: { type: 'object', properties: { legit: { type: 'integer' }, fraud: { type: 'integer' } } },
          },
          thresholds: { type: 'object', properties: { review: { type: 'integer' }, block: { type: 'integer' } } },
        },
      },
      StreamTx: {
        type: 'object',
        description: 'Payload of the `tx` server-sent event.',
        properties: {
          id: { type: 'string' },
          at: { type: 'string', format: 'date-time' },
          card: { type: 'string', description: 'Last 4 digits' },
          merchant: { type: 'string' },
          city: { type: ['string', 'null'] },
          country: { type: 'string' },
          channel: { type: 'string', enum: ['pos', 'atm', 'ecommerce'] },
          amountCrc: { type: 'number' },
          amount: { type: 'number' },
          currency: { type: 'string', enum: ['CRC', 'USD'] },
          mcc: { type: 'string' },
          score: { type: 'integer' },
          decision,
          reasons: { type: 'array', items: { type: 'string' } },
          reasonsEn: { type: 'array', items: { type: 'string' } },
          hits: { type: 'array', items: { type: 'object', properties: { rule: ruleId, points: { type: 'integer' } } } },
          profile: {
            type: 'object',
            description: 'Card profile before this purchase',
            properties: {
              txCount: { type: 'integer' },
              typicalCrc: { type: 'integer' },
              knownCountries: { type: 'array', items: { type: 'string' } },
              knownDevices: { type: 'integer' },
              lastCity: { type: ['string', 'null'] },
            },
          },
          latencyMicros: { type: 'number' },
          truth: { type: 'object', properties: { fraud: { type: 'boolean' }, scenario: { type: ['string', 'null'] } } },
        },
      },
    },
  },
} as const
