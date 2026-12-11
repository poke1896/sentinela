# Threat model (short)

| Threat | Where | Mitigation |
|---|---|---|
| Unauthorised scoring / probing the rules | `POST /v1/transactions` | API keys (24+ chars) compared as SHA-256 digests in constant time; endpoint closed in production until keys exist; per-key/IP rate limit (600/min) |
| Memory exhaustion with random card ids | profile store | LRU store capped by `MAX_CARDS`; sliding windows pruned to 30 min |
| Oversized or malformed payloads | API | 16 KiB body limit; strict zod schema (422 with field paths, never stack traces) |
| Attacker "teaching" the model | engine | profiles learn only from approved payments |
| Poisoned exchange rate | Hacienda integration | schema validation + sane range (200–2000 CRC/USD); timeout; last good value kept |
| Forged or replayed alerts | webhooks | HMAC-SHA256 over `timestamp.body`, constant-time verify, 5-minute window; HTTPS only, redirects refused |
| Slow alert receiver blocking authorisations | webhooks | async delivery, bounded queue (drops and logs), timeout and capped retries |
| Card data exposure | everywhere | tokens only; alerts and the live stream show the last four digits at most |
| Live-demo abuse | `GET /v1/stream` | per-viewer isolated simulation, 50 s per stream, 40 concurrent streams, 30 opens/min per IP |
| XSS / clickjacking in the dashboard | web | CSP without inline scripts or styles, DOM built with `textContent`, `frame-ancestors 'none'`, self-hosted fonts |
| Supply chain | CI | pinned actions and image digests, npm signature audit, OSV, Trivy, SBOM, cosign + SLSA provenance |
