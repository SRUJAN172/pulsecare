# PulseCare architecture and operating rules

## System shape

PulseCare is a modular monolith: one Express API serves role-guarded REST routes, one MongoDB database stores operational and clinical records, and one React client serves patient, caregiver, doctor, and hospital workflows. The reminder engine and appointment planner run as background work in the API process. Gemini and Twilio are optional adapters; deterministic templates and the phone simulator keep local demos independent of those providers.

This keeps the prototype deployable as a single service while preserving clear boundaries between routes, domain services, persistence models, and external providers. Split services only when measured load or independent release needs justify the extra operational cost.

## Important invariants

- A reminder may move only inside the clinician's allowed window. Critical-timing medicines stay at the prescribed time.
- Demo accounts and destructive demo routes are disabled in production. Production startup requires a strong JWT secret and an explicit MongoDB URI.
- Patient and caregiver access is role checked; patient-owned records are queried using the authenticated user ID.
- AI calls go through the privacy gateway and audit log. Local OCR keeps prescription images on the server; the English OCR model is fetched and cached on first use.
- External webhooks must be authenticated with provider signatures.
- Login, registration, and prescription scans use shared fixed-window limits in MongoDB; only hashed client keys are retained until the window expires.
- Background schedule work is protected by an atomic MongoDB lease so multiple API replicas do not all run the same cron cycle.

## Scheduling and consistency

Daily plan creation is idempotent through the reminder unique index. The scheduler lease uses a unique MongoDB record with an expiry and periodic renewal. A replica that cannot acquire the lease skips the cycle; if the owner crashes, another replica can acquire it after expiry. The lease is coordination, not a distributed queue: the current worker still processes due reminders sequentially in bounded batches. For sustained high volume, move delivery to a durable queue/outbox and scale consumers independently.

MongoDB remains the source of truth for reminders and adherence. Writes that affect the adaptive model happen only after a persisted patient response. External delivery cannot be made exactly once across a network failure; provider message IDs and delivery status should be retained when adding automated retries.

## Resilience and operations

- /api/health is a lightweight liveness endpoint. /api/readyz returns 503 until MongoDB is connected.
- Each request receives an X-Request-Id; logs omit paths and bodies so health information is not copied into routine access logs.
- The process stops accepting requests, stops cron work, and disconnects MongoDB on SIGTERM or SIGINT.
- MongoDB connection pools are configurable with MONGO_MIN_POOL_SIZE and MONGO_MAX_POOL_SIZE.
- GitHub Actions runs unit tests and a production client build on pushes and pull requests to main.

## Scaling path

1. Move reminder and notification delivery to a transactional outbox plus a durable queue, with retry and dead-letter policies.
2. Add database migrations and explicit index deployment before turning off automatic index creation in production.
3. Add metrics and tracing for API latency, queue lag, Twilio failures, OCR latency, and AI fallback rates.
4. Introduce read replicas or service boundaries only after query and traffic measurements identify the bottleneck.
