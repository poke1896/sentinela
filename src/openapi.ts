/** Hand-written OpenAPI 3.1 description of the public API. */

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` })
const json = (schema: object) => ({ 'application/json': { schema } })
const errorResponse = (description: string) => ({ description, content: json(ref('Error')) })

const decision = { type: 'string', enum: ['approve', 'review', 'block'] }
const ruleId = {
  type: 'string',
  enum: ['velocity', 'amount_anomaly', 'impossible_travel', 'card_testing', 'new_country', 'night_cash', 'risky_merchant', 'new_device', 'structuring', 'account_takeover', 'sim_swap'],
}

const authRuleId = {
  type: 'string',
  enum: ['password_spray', 'brute_force', 'mfa_fatigue', 'impossible_travel_login', 'kerberoasting_signal', 'ntlm_downgrade', 'new_country_privileged', 'service_account_interactive'],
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
    '/v1/credit/score': {
      post: {
        summary: 'Score a personal-loan application with the illustrative points scorecard',
        description: 'More points means more risk. Stores no applicant data; only a random reference, the decision and the points go to the audit log.',
        requestBody: { required: true, content: json(ref('CreditRequest')) },
        responses: {
          '200': { description: 'Credit decision', content: json(ref('CreditResult')) },
          '400': errorResponse('Invalid JSON or invalid request (`issues` lists the fields)'),
          '413': errorResponse('Payload too large (limit 16 KiB)'),
          '429': errorResponse('Rate limit exceeded'),
        },
      },
    },
    '/v1/auth/assess': {
      post: {
        summary: 'Score one authentication event for identity attacks (Active Directory / sign-in)',
        description:
          'Defensive and illustrative. More points means more risk; review from 40, block from 70. The engine reads events the bank\'s own systems produced and keeps a small in-memory profile per account and per source. Unknown keys are rejected (strict schema). Review and block decisions go to the audit log with an opaque, keyed-hash subject: the account name and the address are never stored there.',
        requestBody: { required: true, content: json(ref('AuthEvent')) },
        responses: {
          '200': { description: 'Assessment', content: json(ref('AuthAssessment')) },
          '400': errorResponse('Invalid JSON'),
          '413': errorResponse('Payload too large (limit 16 KiB)'),
          '415': errorResponse('Content-Type must be application/json'),
          '422': errorResponse('Invalid event or unknown keys (`issues` lists the fields)'),
          '429': errorResponse('Rate limit exceeded'),
        },
      },
    },
    '/v1/auth/rules': {
      get: {
        summary: 'Identity rules with their MITRE ATT&CK tactic and technique names, thresholds and parameters',
        responses: { '200': { description: 'Identity rule catalogue', content: json({ type: 'object' }) } },
      },
    },
    '/v1/auth/evaluation': {
      get: {
        summary: 'Precision and recall of the identity rules on labelled simulated sign-in traffic',
        responses: { '200': { description: 'Identity evaluation', content: json({ type: 'object' }) } },
      },
    },
    '/v1/credit/scorecard': {
      get: {
        summary: 'The full scorecard: bins and points, log-odds scaling, decision bands and knockouts',
        responses: { '200': { description: 'Scorecard', content: json({ type: 'object' }) } },
      },
    },
    '/v1/audit': {
      get: {
        summary: 'Newest audit entries (hash chain), oldest first',
        parameters: [{ name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 200, default: 50 } }],
        responses: { '200': { description: 'Audit entries', content: json(ref('AuditPage')) } },
      },
    },
    '/v1/audit/verify': {
      get: {
        summary: 'Recompute the retained hash chain on the server',
        responses: { '200': { description: 'Verification', content: json(ref('AuditVerification')) } },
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
          phoneChangedHoursAgo: {
            type: 'number',
            minimum: 0,
            maximum: 87600,
            description:
              "Optional. The bank's own signal: hours since the customer's phone number or SIM was changed. 48 hours or less on a transfer (MCC 4829) or a purchase of CRC 100,000 or more adds 65 points (80 with a new device). Absent = the sim_swap rule does nothing.",
          },
        },
      },
      CreditRequest: {
        type: 'object',
        required: ['age', 'monthlyIncomeCrc', 'employment', 'monthsInJob', 'otherMonthlyDebtCrc', 'worstDelinquency24m', 'inquiries6m', 'activeLoans', 'cardUtilization', 'amountCrc', 'termMonths'],
        properties: {
          age: { type: 'integer', minimum: 18, maximum: 80 },
          monthlyIncomeCrc: { type: 'number', exclusiveMinimum: 0 },
          employment: { type: 'string', enum: ['salaried', 'self_employed', 'pensioner', 'informal'] },
          monthsInJob: { type: 'integer', minimum: 0 },
          otherMonthlyDebtCrc: { type: 'number', minimum: 0 },
          worstDelinquency24m: { type: 'string', enum: ['none', '1_30', '31_60', '61_90', '90_plus'] },
          inquiries6m: { type: 'integer', minimum: 0 },
          activeLoans: { type: 'integer', minimum: 0 },
          cardUtilization: { type: 'number', minimum: 0, maximum: 1.5 },
          amountCrc: { type: 'number', exclusiveMinimum: 0 },
          termMonths: { type: 'integer', minimum: 6, maximum: 120 },
          annualRatePct: { type: 'number', minimum: 1, maximum: 60, default: 18 },
        },
      },
      CreditResult: {
        type: 'object',
        required: ['reference', 'decision', 'probabilityOfDefault', 'points', 'monthlyPaymentCrc', 'dti', 'knockout', 'breakdown', 'reasons', 'scaling'],
        properties: {
          reference: { type: 'string', description: 'Random applicant reference also written to the audit log' },
          decision: { type: 'string', enum: ['approve', 'review', 'decline'] },
          probabilityOfDefault: { type: 'number' },
          points: { type: 'integer' },
          monthlyPaymentCrc: { type: 'number' },
          dti: { type: 'number' },
          knockout: {
            oneOf: [{ type: 'null' }, { type: 'object', properties: { reason: { type: 'string' }, reasonEn: { type: 'string' } } }],
          },
          breakdown: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                label: { type: 'string' },
                labelEn: { type: 'string' },
                bin: { type: 'string' },
                binEn: { type: 'string' },
                points: { type: 'integer' },
                maxPoints: { type: 'integer' },
              },
            },
          },
          reasons: {
            type: 'array',
            maxItems: 3,
            items: { type: 'object', properties: { reason: { type: 'string' }, reasonEn: { type: 'string' }, points: { type: 'integer' } } },
          },
          scaling: { type: 'object', properties: { basePoints: { type: 'integer' }, baseOdds: { type: 'number' }, pdo: { type: 'integer' } } },
        },
      },
      AuditEntry: {
        type: 'object',
        required: ['seq', 'at', 'kind', 'subject', 'decision', 'score', 'prevHash', 'hash'],
        properties: {
          seq: { type: 'integer' },
          at: { type: 'string', format: 'date-time' },
          kind: { type: 'string', enum: ['tx_decision', 'credit_decision', 'auth_decision'] },
          subject: { type: 'string', description: 'Tokenised card id or random applicant reference; never personal data' },
          decision: { type: 'string' },
          score: { type: 'integer' },
          prevHash: { type: 'string', pattern: '^[0-9a-f]{64}$' },
          hash: { type: 'string', description: "sha256 hex of prevHash + '|' + canonical JSON (keys sorted, no whitespace) of the entry without `hash`" },
        },
      },
      AuditPage: {
        type: 'object',
        required: ['anchor', 'entries'],
        properties: { anchor: { type: 'string', description: 'prevHash of the oldest retained entry (64 zeros until the log is trimmed)' }, entries: { type: 'array', items: ref('AuditEntry') } },
      },
      AuditVerification: {
        type: 'object',
        required: ['ok', 'checked', 'brokenAt'],
        properties: { ok: { type: 'boolean' }, checked: { type: 'integer' }, brokenAt: { type: ['integer', 'null'] } },
      },
      RuleHit: {
        type: 'object',
        required: ['rule', 'points', 'reason', 'reasonEn'],
        properties: { rule: ruleId, points: { type: 'integer' }, reason: { type: 'string' }, reasonEn: { type: 'string' } },
      },
      AuthEvent: {
        type: 'object',
        additionalProperties: false,
        required: ['user', 'sourceIp', 'country', 'outcome', 'mfa', 'newDevice', 'privileged', 'serviceAccount'],
        properties: {
          user: { type: 'string', pattern: '^[A-Za-z0-9_.@-]{1,64}$' },
          sourceIp: { type: 'string', description: 'IPv4 or IPv6 address of the source' },
          country: { type: 'string', pattern: '^[A-Z]{2}$' },
          asn: { type: 'integer', minimum: 1, maximum: 4294967295 },
          at: { type: 'string', format: 'date-time', description: 'Defaults to the server clock' },
          outcome: { type: 'string', enum: ['success', 'failure'] },
          mfa: { type: 'string', enum: ['none', 'passed', 'failed'] },
          newDevice: { type: 'boolean' },
          privileged: { type: 'boolean' },
          serviceAccount: { type: 'boolean' },
          authProtocol: { type: 'string', enum: ['password', 'kerberos', 'ntlm', 'oauth'] },
          spnRequested: { type: 'boolean' },
        },
      },
      AuthAssessment: {
        type: 'object',
        required: ['user', 'sourceIp', 'score', 'decision', 'hits', 'evaluatedAt'],
        properties: {
          user: { type: 'string' },
          sourceIp: { type: 'string' },
          score: { type: 'integer', minimum: 0, maximum: 100 },
          decision,
          hits: {
            type: 'array',
            items: { type: 'object', properties: { rule: authRuleId, points: { type: 'integer' }, reason: { type: 'string' }, reasonEn: { type: 'string' } } },
          },
          evaluatedAt: { type: 'string', format: 'date-time' },
        },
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
