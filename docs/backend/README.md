# Palito backend review

Start with the [web and mobile workflow review](ui-workflow-review.md) for release blockers and checks by role. The [development plan](implementation-plan.md) and [current results](progress.md) track the work after M10.

For feature flags and pilot controls, read [the livestock pilot guide](livestock-pilot.md). The current immutable preflight manifest contains **27 migrations**, including the nine reviewed at M10.

M5 (jobs, reminders & recovery), M6 (financial foundation & lending sandbox), M7 (insurance & claim settlement sandbox), M8 (telemetry/AI/calls/commerce/admin extensions), M9 (system QA & security matrix), and M10 (deployment preparation & controlled pilot readiness) are implemented for review after verified M4. Read [current progress](progress.md), [deployment & pilot M10](deployment-pilot-m10.md), [QA & security M9](qa-security-m9.md), [extensions M8](extensions-m8.md), [insurance M7](insurance-m7.md), [lending M6](lending-m6.md), [ops M5](ops-m5.md), [healthcare](healthcare.md), [identity](identity.md) and [runnable setup](../../backend/README.md). No production deployment/migration, merge, paid activation, real money transfer, or real OTP campaign is included.

The website and Expo app use verified sign-in and PostgreSQL-backed workspaces. Demo components remain in source as design references and isolated test material. The application routes exclude the demo workbench and sample farm.

- `/identity` offers farmer signup and sign-in with phone verification, as well as activation for reserved existing accounts. Staff invitations, verified email and MFA are handled by the staff identity screens.
- `/care` includes M4 care plus M5 notification inbox, `notify-v1` preferences, daily `Asia/Dhaka` adherence, and M8 published content, bounded AI triage, and pharmacy catalog/orders. Booking defaults off (`HEALTHCARE_NO_CHARGE_PILOT=true` enables BDT 0 pilot only).
- All signed-in accounts can open **Inbox & support** at `/inbox`, including staff without an enabled finance or clinical workspace. Mobile push taps open the inbox. Only the authenticated server response supplies the records to open.
- In `/inbox` or `/care`, open **Help & support** to send an account-scoped message and view replies. Authorized platform administrators answer in **Support inbox** under `/operations`. The [API contract](api-contracts.md#support-requests) describes visibility and delivery.
- `/finance` exposes M6 lending & M7 insurance/claim settlement sandbox workflows (`FINANCE_SANDBOX_ENABLED=true`, default off `503`), clearly displaying non-withdrawable sandbox disclosures.
- The original M8 telemetry, AI, call tokens and commerce simulations require the extensions sandbox. Educational publication, user administration and summary reports work independently through the protected API.
- The M23 veterinary advisory uses a separate OpenAI provider setting and the authenticated care screens. It accepts text, reviewed dictation and an owned animal photo. Follow the [advisory runbook](runbook.md#openai-veterinary-advisory) for local verification and release acceptance.
- M23 video consultations use a separately configured LiveKit Cloud project. The website and native app offer video on eligible visits for the assigned farmer and veterinarian. See the [video runbook](runbook.md#livekit-video-consultations).
- M23 private uploads can use S3-compatible storage after the worker verifies each object. PostgreSQL-backed and migrated uploads share the same authenticated download paths. Follow the [private storage runbook](runbook.md#private-object-storage).
- M23 physical telemetry uses a versioned HTTPS gateway contract and the signed-in farmer's animal passport. Follow the [physical sensor runbook](runbook.md#physical-livestock-sensors).
- M23 mobile push can use an approved Expo project with authenticated device registration, receipt tracking and scoped token revocation. Follow the [mobile push runbook](runbook.md#mobile-push-notifications).
- **Voice & Gemini AI:** Authenticated `POST /api/v1/ai/transcribe` powers universal Bangla/English field-aware voice typing across Web (`MediaRecorder`) and Mobile/Expo Go (`expo-audio`) using `@google/genai` (`store: false`, `<= 2 MiB`, never persists or logs audio). `GET /api/v1/tts` provides Bangla/English voice readback, and `/api/v1/ai/chat/*` powers the role-scoped Farm Assistant.
- **Retired partnerships module:** The earlier local farm/animal investment ("partnerships") endpoints and UI have been removed; its historical migration (`20261222001300_local_partnerships`) remains in the immutable 27-migration manifest.
- The deployment preflight verifies the 27-migration manifest and tier settings. Run `npm run preflight:deploy --workspace @palito/backend` with the intended configuration. The [M10 report](deployment-pilot-m10.md) records historical pilot checks.

| Document | Purpose |
|---|---|
| [Progress](progress.md) | Current production development, executed checks, and environment boundaries |
| [Deployment & Pilot M10](deployment-pilot-m10.md) | Environment tiers, least-privilege roles, immutable migration preflight, SLO/rollback triggers, pilot readiness matrix |
| [QA & Security M9](qa-security-m9.md) | Automated security matrix (`SEC-DEMO`, `SEC-AUTH`, `SEC-INPUT`, `SEC-SCOPE`, `SEC-IOT`, `SEC-AI`, `SEC-LOG`) & residual boundaries |
| [Extensions M8](extensions-m8.md) | Telemetry/alerts (M8a), bounded AI (M8b), call tokens/emergencies (M8c), commerce (M8d), admin content/exports (M8e) |
| [Insurance M7](insurance-m7.md) | Policy enrollment, confirmed-premium activation, vet referral/opinion, maker/checker claim decision, debt-first settlement |
| [Lending M6](lending-m6.md) | Opt-in sandbox gate, maker/checker valuations, 70% LTV cap, collateral locks, ledger triggers, HMAC webhooks |
| [Ops M5](ops-m5.md) | Outbox worker, reminder/escalation sweeps, adherence, file cleanup, ops admin endpoints, backup rehearsal |
| [Healthcare](healthcare.md) | Actual M4 routes, consent, state/time rules and private file protocol |
| [Identity](identity.md) / [M3 operator runbook](m3-operator-runbook.md) | Firebase, current memberships, staff MFA, sessions and live setup gates |
| [Database](database.md) | Relational foundation and restricted roles |
| [Architecture](architecture.md) / [API contracts](api-contracts.md) | Baseline contracts superseded per milestone by `identity.md`, `healthcare.md`, `ops-m5.md`, `lending-m6.md`, `insurance-m7.md`, `extensions-m8.md` |
| [Traceability](requirements-traceability.md) / [Command inventory](command-inventory.md) | Preserved 65 PAL requirements and 53 demo command mappings |
| [Decisions](decisions.md) / [Security](security.md) | Policy ownership, sandbox gates, and trust boundaries |
| [Milestones](implementation-plan.md) / [Runbook](runbook.md) | Delivery gates, worker startup, and verification commands |
| [Source plan](source-plan.md) | Historical uploaded baseline |

M0–M16 checkpoints document earlier milestones. Follow [current progress](progress.md) for PostgreSQL 18.7, Firebase emulator and browser evidence, and the [runbook](runbook.md) for backup and restore. The live provider and physical-device checks remain release requirements.
