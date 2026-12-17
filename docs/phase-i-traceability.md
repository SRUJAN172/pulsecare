# Phase I requirements traceability

This matrix translates the supplied Phase I report into implementation checks. The report is a requirements source; its reported experimental results are not results produced by this repository.

| Requirement from the report | Project implementation | Verification boundary |
| --- | --- | --- |
| Four role portals with authenticated, role-checked access | React client and Express authentication/role middleware | CI covers server unit tests and client production build; deployment authorization still needs an integration environment |
| Clinician prescribed timing is a hard boundary; critical medicines stay at prescribed time | Adaptive reminder engine clamps candidate times to medication windows | Unit tests cover bandit selection and clamping; no clinical validation is claimed |
| Replies update adherence and per-slot learning | Reminder response lifecycle and Thompson-sampling service | Unit tests cover strategy/reward behavior; provider delivery is not exercised in CI |
| English, Hindi and Telugu reminders with a reviewed fallback | AI gateway and multilingual templates | Unit tests cover privacy and parser behaviors; real language quality needs human review |
| Minimize and redact identifiers before AI requests; keep an auditable sanitized prompt | Privacy gateway and audit model | Synthetic redaction tests only; report's 1% unlabelled third-party-name detection result is a known gap, not a guarantee |
| Caregiver and care-team escalation respects patient consent | Consent-aware role and escalation paths | Unit tests cover selected service behavior; consent revocation needs end-to-end integration coverage |
| OCR suggestions stay unverified until clinician review | Prescription upload and doctor verification workflow | OCR needs its language data on first use; handwritten prescription accuracy is not guaranteed |
| Appointment preparation and doctor pre-visit summaries | Appointment and clinical insight services | Covered by application flows; no live-clinic validation |
| Core operations under one second on modest hardware | Performance target from the report | Not yet benchmarked in CI. Measure p50/p95 with a documented dataset and hardware before making an SLA claim |
| Provider webhooks and production channels are safe | Twilio signature verification and simulator fallback | Signature/parser unit tests run in CI; live WhatsApp/SMS provider acceptance and template approval remain external setup |

## System design decisions

- Keep the application as a modular monolith while its measured load is small. Routes, domain services, persistence and provider adapters have separate boundaries.
- MongoDB is the source of truth. Unique indexes protect daily reminder creation; a renewable database lease prevents every replica from executing the same scheduler cycle.
- Rate-limit state is shared across replicas and stores hashed client keys with TTL expiry.
- The scheduler currently processes bounded batches sequentially. For larger workloads, use a transactional outbox and durable queue with retry, deduplication and dead-letter handling.
- Provider delivery is at-least-once across network failures unless the provider supplies an idempotency mechanism. Do not treat a successful local write as proof of message delivery.
- Production startup requires explicit secure configuration; demo seeding and demo routes are disabled by default in production.
- Liveness and readiness are separate so an orchestrator can restart a dead process and avoid routing traffic to an instance without its database.

## Phase II priorities from the report

The report lists forgetting-factor bandit updates, learning from privacy-safe similar-patient cohorts, multilingual named-entity detection, weekly caregiver summaries, verified medicine-information retrieval, voice reminders, refill-gap review, doctor analytics, and a mock ABHA consent flow as proposed work. These are not represented as completed features here. Prioritize each behind explicit consent, clinical review, measurable evaluation, and failure-safe behavior before enabling it in a real care setting.
