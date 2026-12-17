# PulseCare — Personalized Patient Reminder System

**"From one-way reminders to closed-loop adherence care."**
Hospitals already remind patients *before* events (appointments, lab tests). Nobody follows the 30–90 days **between** visits — when chronic-disease medicines are actually missed. PulseCare closes that loop: it reminds, listens for the reply, learns the patient's pattern, adapts, and escalates — patient → family caregiver → care team — only when needed.

---

## Quick start

Requirements: **Node.js 18.18+** (tested on Node 22) and either a local MongoDB **or nothing at all** (see option B).

```bash
# 1. Install everything (root, server, client)
npm run install-all

# 2A. With MongoDB running on mongodb://127.0.0.1:27017
npm run dev

# 2B. No MongoDB installed? Use the built-in in-memory database
#     (first start downloads a MongoDB binary, ~1 minute; data resets on restart)
npm run dev:memory
```

Open **http://localhost:5173**. The database seeds itself on first start. Re-seed any time with `npm run seed` (or the reset endpoint).

Single-port production run: `npm test && npm start` → http://localhost:5000

### Demo accounts (password `Demo123!` for all)

| Role | Email | Persona |
|---|---|---|
| Patient | patient@example.com | Ramesh Kumar, 58, type 2 diabetes + hypertension, Telugu, misses his 2 PM dose |
| Caregiver | caregiver@example.com | Priya Kumar, Ramesh's daughter |
| Doctor | doctor@example.com | Dr. Ananya Rao, Endocrinology (4 patients) |
| Hospital | hospital@example.com | Sunrise Multispeciality Hospital, Hyderabad |

A bar at the top of every screen switches personas in one click.

### Optional: real AI and real WhatsApp
Everything works without keys (deterministic fallbacks + a built-in phone simulator). To go live, edit `server/.env` (copy `server/.env.example` first):

- **Gemini:** set `AI_API_KEY` (get one free at Google AI Studio). `AI_MODEL=gemini-flash-latest` always points to Google's newest Flash model (`gemini-1.5-flash` has been retired).
- **Twilio WhatsApp:** set `TWILIO_ACCOUNT_SID` and `TWILIO_AUTH_TOKEN`, join the Twilio WhatsApp sandbox from your phone, set the patient's WhatsApp number in *Settings & privacy*, then expose the server (`ngrok http 5000`) and set the sandbox's "When a message comes in" webhook to `https://<ngrok-url>/api/channels/twilio/inbound`. Set `TWILIO_WEBHOOK_URL` to that exact public URL; inbound requests without a valid Twilio signature are rejected.

---

## Demo script (≈5 minutes)

1. **Patient (Ramesh)** — *Today* shows the day ribbon: each medicine's allowed window (band), prescribed time (tick) and when the reminder actually goes out (bell). The 2 PM Metformin reminder has moved to **2:30 PM, his lunch time** — learned by the engine, still inside the doctor's window.
2. Click **Send now** on a pending dose → open **WhatsApp**: the reminder arrives in Telugu. Reply `1` → recorded as taken, confirmation in Telugu. Type a question → the assistant answers.
3. Click **Simulate a missed 2 PM dose** three times and watch the ladder: check-in to Ramesh → **Priya alerted** → **care-team alert with clinical brief**.
4. **Caregiver (Priya)** — sees the alert, "I checked in", sends a nudge, can confirm a dose on his behalf (if Ramesh allowed it).
5. **Doctor** — Ramesh is in *Needs your attention*. Open him → **Prepare summary** (pre-visit brief), fasting sugar vs missed doses (≈164 vs 126 mg/dL), **Adaptive engine** tab (what the bandit learned), prescribe with **Simplify for the patient**, verify patient-uploaded medicines, triage the alert.
6. **Patient → Add prescription** → *Use sample prescription* → *Read prescription*: local OCR + parser extracts all four medicines (incl. "1-0-1" notation and a weekly Vitamin D) and shows exactly what text the AI would see, with identifiers masked.
7. **Patient → Settings & privacy** — consent switches and **What the AI saw** (every AI request, as sent).
8. **Hospital** — facility adherence by department, escalation queue (no clinical details), reassign attending doctors.

---

## How it answers the panel's questions

| Concern | Design answer |
|---|---|
| "Why would doctors share medication data?" | They don't have to. A prescription belongs to the patient's record. Three onboarding paths: (A) hospital-deployed — the doctor prescribes inside the hospital's own system; (B) **patient uploads the prescription** (OCR), doctor only verifies; (C) future: ABHA/ABDM consent-based pull. Doctors get value back: the **pre-visit summary**. |
| "Patients won't share sensitive data" | **Data minimisation** (diagnosis optional, never sent to AI unless opted in), **de-identification gateway** before every LLM call, **granular consent** (doctor / vitals / AI personalisation / caregiver permissions), role-based views (hospital admins never see medicines or diagnoses), **transparency log** of every AI request. Aligned with the DPDP Act, 2023. |
| "Hospitals already send reminders — is the USP valid?" | Those are one-way, event-based reminders. PulseCare is **closed-loop and between visits**: response tracking (one-digit WhatsApp replies), pattern detection, adaptive timing, graduated escalation. |
| "Is 'adaptive' real or just AI text?" | Real learning: **Thompson-sampling multi-armed bandit** per patient × medicine × slot, with a hard clinical safety constraint (`allowedWindow`). |

---

## Algorithms

### 1. Vulnerable-window detection (`server/src/services/adaptive/windowAnalyzer.js`)
For each time of day and each (medicine, slot): recency-weighted adherence with decay 0.9/day, plus median response latency.
A window is **vulnerable** if (≥3 doses) and weighted adherence < 60% **or** median latency > 45 min.

*Example:* Ramesh's 2 PM Metformin, taken on ~half the last 14 days, recent misses weighted higher → 52% weighted, median delay 58 min → vulnerable.

### 2. Adaptive reminder engine — Thompson sampling (`bandit.js`)
Four strategies ("arms"): on time + gentle · aligned to meal routine · 15 min early + motivational · on time + 20-min follow-up nudge.
Each arm keeps a Beta(α, β) posterior. Daily: sample θᵢ ~ Beta(αᵢ, βᵢ), use the arm with the highest sample.
Reward: 1 if taken ≤ 30 min after the reminder, 0.5 if taken later, 0 if skipped/missed → α += r, β += 1 − r.

*Example (seeded):* "aligned to routine" = Beta(5.5, 1.5) → mean 79%; "on time" = Beta(1.5, 4.5) → mean 25%. The engine almost always picks routine alignment, so the 2 PM reminder goes out at his 2:30 PM lunch.

**Safety constraint:** `computeSendTime` clamps every send time to `[prescribed − beforeMins, prescribed + afterMins]` set by the doctor; `criticalTiming` medicines (e.g. anticoagulants) are never moved. *The reminder may move; the prescription may not.*

### 3. Risk score (0–100)
`0.8 × (100 − adherence14) + 8 × vulnerableWindows(≤2) + 6 × consecutiveMisses(≤4) + 4 × misses72h(≤3)` → low < 25 ≤ moderate < 50 ≤ high.

### 4. Graduated escalation ladder (`escalationService.js`)
Misses in the last 72 h: **1** → supportive check-in to patient · **2** → caregiver alert (WhatsApp + in-app), if linked and permitted · **≥3** or risk ≥ 70 → care-team alert with clinical brief to doctor + hospital, **only if the patient consented**. Repeat misses update the open alert instead of flooding the queue.

### 5. Prescription understanding (`prescriptionParser.js`, `ocrService.js`)
Local Tesseract OCR (the English model downloads and caches on first use; the image is processed on the server) → de-identification → Gemini structuring (or heuristic parser) → times planned from meal routine. Understands `1-0-1`, `OD/BD/TDS/QID/HS/SOS`, before/after food, duration and weekly doses. Opt-in "vision" mode sends the image to Gemini only with explicit consent.

---

## Architecture

```
React 18 + Vite + Tailwind 4 + Recharts          (client/)
   │  /api (JWT, role-guarded)
Express 5 REST API                                (server/src/routes)
   ├─ Reminder engine (node-cron, every minute): plan → dispatch → follow-up → detect misses
   ├─ Adaptive layer: window analyzer + Thompson-sampling bandit + allowedWindow clamp
   ├─ Escalation ladder: patient → caregiver → care team
   ├─ AI gateway: de-identify → Gemini (@google/genai) → re-identify; audit log; deterministic fallback
   ├─ Channels: in-app · WhatsApp/SMS via Twilio (or simulator) · inbound webhook (1/2/3 + chatbot)
   └─ OCR: tesseract.js (local)
MongoDB + Mongoose — 18 schemas                   (server/src/models)
```

**Roles:** Patient · Caregiver · Doctor · Hospital admin.
**Languages:** reminders, replies and chat in English, Hindi and Telugu.

## Project structure
```
server/src/
  config/        env + DB (MongoDB or in-memory)
  models/        User, PatientProfile, DoctorProfile, HospitalProfile, CaregiverLink, Medication,
                 Reminder, AdherenceRecord, Alert, Notification, AIInsight, StrategyStat,
                 ChatMessage, MessageLog, LLMAuditLog, Appointment, HealthcareTask, VitalLog
  services/      reminderEngine, escalationService, adherenceService, previsitService, chatService, ocrService
    adaptive/    bandit.js, windowAnalyzer.js
    ai/          aiService.js (Gemini), deidentify.js, templates.js (en/hi/te), fallback.js, prescriptionParser.js
    channels/    index.js (Twilio/simulator), inbound.js (WhatsApp replies)
  routes/        auth, patient, doctor, hospital, caregiver, ai, channels, demo
  seed/          deterministic demo data (14 days of history)
client/src/
  components/    DayRibbon, PhoneSimulator, AlertCard, charts, ui kit, Layout
  pages/         patient/*, caregiver/*, doctor/*, hospital/*, Login
```

## Disclaimers
PulseCare optimises reminder communication and adherence follow-up. It does **not** diagnose, and never changes a prescription: every medicine, dose and timing window comes from a licensed clinician (patient-uploaded medicines stay "unverified" until the doctor confirms). Sample data only; not for clinical use.

## Future scope
ABHA/ABDM consent-manager integration for prescription pull · pharmacy refill integration · IVR voice calls for patients who don't read · smart pill-box confirmation · federated evaluation of the bandit across hospitals.


## Tests

Run `npm test` from the repository root. The server suite covers adaptive rewards and safety limits, weak-slot detection, prescription parsing, one-digit and multilingual replies, privacy redaction, and Twilio webhook signature validation. The same command builds the client. GitHub Actions runs these checks for pushes and pull requests to `main`.

Tesseract processes prescription images locally. The first OCR request downloads the English language model from the Tesseract.js data CDN and caches it in the server's temporary directory, so the first use needs network access.


## Production architecture notes

The application stays a modular monolith while usage is small. Production startup requires an explicit MongoDB URI and a strong JWT secret; demo seeding and demo routes are disabled. MongoDB-backed rate limits protect login, registration, and prescription scans across replicas. Cron work uses a renewable MongoDB lease so multiple API replicas coordinate. Health and readiness probes are available at /api/health and /api/readyz. See docs/architecture.md for consistency rules, scaling limits, and the next infrastructure steps.
