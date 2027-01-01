# Livestock Pilot & Feature Flags

Use the repository's local Node **24.22.3**, PostgreSQL 18, and Firebase Auth emulator setup. Run the migration preflight and deploy only to a disposable development database. Start the API and outbox worker with matching flags. Optional switches default to `false`.

| Switch | Capability | Verification |
|---|---|---|
| `CALVES_ENABLED` | Register calves and maintain growth history in Farm & care | Compare mother and child passports; edit weight, mark adult, and verify the tag stays unchanged. |
| `VACCINES_ENABLED` | Owner vaccine reports, signed vaccination-only visits, schedules and boosters | Test a scheduled visit and then a dose; only a signed administered dose counts as verified. |
| `AREA_ALERTS_ENABLED` | District and upazila subscriptions and veterinary disease warnings | Choose an area on each account, publish a local or district warning as a vet, and close/revise it. |
| `BANGLA_VOICE_ENABLED` | Universal Bangla & English voice typing (`POST /api/v1/ai/transcribe`) and on-demand voice playback (`GET /api/v1/tts`) | Works on **Web** (`MediaRecorder`) and **Mobile / Expo Go** (`expo-audio`) when `AI_ADVISORY_PROVIDER=gemini` and `GEMINI_API_KEY` are configured. Manual typing always remains available. |
| `AI_CHAT_ENABLED` | Role-scoped Gemini Farm Assistant chat with animal context and photo attachments | Open the Farm Assistant drawer/modal as a farmer, ask in Bangla or English (typed or spoken), and verify clinical urgency badges and vet handoff actions. |
| `PUSH_PILOT_ENABLED` | Optional Expo delivery alongside inbox notices | Requires separately approved non-production credentials, an Expo project, and development builds. |

> **Note:** The earlier experimental local farm/animal investment ("partnerships") module has been removed from the API, shared workspaces, and Web/Mobile UI. Its historical PostgreSQL migration (`20261222001300_local_partnerships`) remains in the immutable 27-migration SHA-256 manifest so database upgrade history stays intact without destructive DDL.

## Local Exercise

Follow the [root README](../../README.md) with synthetic identities. Enable these local flags in `backend/.env` (keeping one entry per key):

```dotenv
CALVES_ENABLED=true
VACCINES_ENABLED=true
AREA_ALERTS_ENABLED=true
BANGLA_VOICE_ENABLED=true
AI_CHAT_ENABLED=true
AI_ADVISORY_PROVIDER=gemini
GEMINI_API_KEY=your-gemini-api-key
GEMINI_MODEL=gemini-3.5-flash-lite
PUSH_PILOT_ENABLED=false
WORKER_ENABLED=true
```

Run `.\scripts\start-palito.ps1` (Windows) or start the API, worker, Web, and Expo Metro terminals manually.

## User Journeys

- **Local Area & Disease Alerts:** Choose **Set area** in `/care` to subscribe to district/upazila disease warnings. The area list uses the Bangladesh National Portal upazila snapshot. An active, verified clinic vet records a private finding and confirms a broadcast; recipients see only standardized disease category, area, species, status, severity, issue time, and contact guidance (never farmer PII or animal IDs).
- **Calves & Digital Passports:** Register cattle, buffalo, goat, or sheep with optional maternal linkage, current measured weight, birth weight, and private photo attachment. A recorded calf remains a calf until the owner confirms adulthood.
- **Vaccination Visits:** A vet uses **Vaccination visit** during an authorized appointment. The 09:00 Bangladesh reminder schedules at 03:00 UTC for the selected date; subsequent verified entries for the same vaccine supersede earlier reminders.
- **Universal Voice Typing & Playback:**
  - Farmers tap **বলুন / Speak** on any form field (farm name, district, address, area, animal name, breed, weight, estimates), the Urgent Visit symptoms field, or the AI Farm Assistant composer.
  - Web records via `MediaRecorder` and Mobile (including **Expo Go**) records via `expo-audio`, uploading compressed audio (`<= 2 MiB`, auto-stop at 25s) to `POST /api/v1/ai/transcribe`.
  - Gemini transcribes Bangladeshi Bangla (`bn-BD`), regional dialects, English, and Bangla-English mixing with Bangladesh's 64 districts and livestock vocabulary, automatically normalizing short form values (`দেড় একর` → `1.5`, `পঞ্চাশ হাজার টাকা` → `50000`, `রংপুর জেলা` → `রংপুর`) while preserving full natural sentences for symptoms and AI chat.
  - Raw audio is processed in memory only (`store: false`), never persisted to disk or PostgreSQL, and never logged. Voice input never submits a form automatically — farmers always review values before saving.
  - Tapping the speaker icon on any card or page guide streams Bangla/English speech via `GET /api/v1/tts` (with `expo-audio` / Web Audio + offline device fallback).

## Service Contracts

All routes use the authenticated `/api/v1` transport with `Idempotency-Key` on writes, CSRF on web cookies, Bearer tokens on mobile, and server-side feature checks.

| Area | Routes and Restrictions |
|---|---|
| Calves | `POST /animals` (optional `calfOrigin`, `motherId`, `birthWeightKg`), versioned `PATCH /animals/:id`, and `GET /animals/:id/passport`. |
| Vaccination | `POST /animals/:id/vaccinations/reports` (owner history), `POST /consultations/:id/vaccinations` (assigned vet + `If-Match`), `GET /vaccination-schedule` (next 100 active reminders). |
| Geography & Alerts | `GET /local-areas`, `POST /me/area`, `GET/POST /area-warnings`, `PATCH /area-warnings/:id` (author vet + `If-Match`). |
| Voice & AI | `POST /ai/transcribe?locale=bn\|en&fieldKind=...` (authenticated raw audio `<= 2 MiB`, `150/day` quota, `30/min` rate limit), `GET /tts?lang=bn\|en&text=...`, `GET/POST /ai/chat/threads` & `/ai/chat/messages`. |
| Inbox & Push | `GET /notifications` (`newestFirst=true`, `unreadOnly=true`, cursor paging), `POST /me/push-device`, `POST /me/push-device/revoke`. |

## Operations & Rollback

Disable any affected flag on the API and worker, restart, and verify access is closed. Keep migration history and all committed records intact. Do not deploy, enable paid services, or transfer real funds from this local guide.
