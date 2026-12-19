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
| Audit log tampering | `GET /v1/audit`, in-memory chain | SHA-256 hash chain (`hash = sha256(prevHash + '\|' + canonical JSON)`); any edit, deletion or reorder breaks verification at that `seq`; bounded to 2,000 entries with a moving `anchor`. Residual risk: whoever controls the whole process can rewrite chain and anchor, so publish the head hash to an external append-only store for stronger guarantees |
| Scorecard abuse (probing the model, scraping decisions) | `POST /v1/credit/score` | same per-key/IP rate limit as scoring (600/min); 16 KiB body limit; strict zod ranges (400 with field paths); the model is public by design (`GET /v1/credit/scorecard`), decisions are illustrative |
| Personal data in logs | audit log, credit endpoint | no income, identity or card numbers are stored: only a tokenised card id or a random applicant reference, the decision and the points |
| Account takeover (someone else controls the customer's access) | `account_takeover` rule | A new device and a new place (country, or a city 300 km or more from the last in-person purchase) inside 30 minutes, followed by a payment of CRC 100,000 or more or a risky merchant, score 70 (block); the first two with a payment of CRC 25,000 or more score 45 (review). The rule replaces the `new_device` / `new_country` points so one cause is never counted twice. Residual risk: a real traveller on a new phone looks the same (the simulator includes them; they land in review and are blocked only with a big payment). A device id the attacker can spoof or reuse defeats the signal |
| SIM swap (one-time codes intercepted after the phone number moves to a new SIM) | `sim_swap` rule, optional `phoneChangedHoursAgo` | Uses the bank's own signal: 48 hours or less since the number/SIM changed plus a transfer (MCC 4829) or a payment of CRC 100,000 or more scores 65 (80 with a new device). Absent field = rule inactive, so it only helps if the integrating bank sends it. Residual risk: legitimate customers who just changed phone; they are reviewed, not blocked, unless the device is also new |
| Cross-site form posts to the write routes | `POST /v1/*` | only `Content-Type: application/json` is accepted (415 otherwise); a browser cannot send that cross-origin without a CORS preflight, and no CORS headers are served |
| Dodging the rate limit with invented API keys | rate limiter | only a configured key gets its own bucket; any other value shares the caller's IP bucket |
| Weaknesses we have not found yet | whole API | `npm run pentest` (also run inside `npm test`) replays an automated attack battery against a local in-process instance and writes `docs/pentest-report.md`; it is a self-assessment, not an independent penetration test |
