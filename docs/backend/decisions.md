# Livestock pilot decisions

Calves keep their original animal identity through adulthood. Owners report vaccine history and vets verify doses. An account chooses its area. Agreements stay offline and spoken commands can open drafts. See the [livestock pilot guide](livestock-pilot.md).

# M0 decisions and policy register

Status: engineering design prepared for user review, 2026-11-15. A proposed product/partner policy is not approved by inclusion here. All affected production capabilities stay blocked until their gates pass.

| ID | Choice / gap | Status and owner | Gate |
|---|---|---|---|
| B01 | NestJS modular monolith, PostgreSQL, Prisma, Firebase Auth, private storage, PostgreSQL outbox worker; preserve Expo/Next.js | Selected from authorized source plan; engineering | M1; pin supported versions only after official compatibility review |
| B02 | Farmer phone OTP with normalized Bangladesh numbers and consent | Selected direction; engineering + product | M3; test real operators, abuse/cost/region controls; emulator proves no SMS delivery |
| B03 | Invite vet/bank/insurer/admin individually; verified email/password primary + SMS MFA via Identity Platform; phone remains contact/second factor | Proposed concrete staff flow for user review; product + security | M3c; verified email, factor enrollment and second-factor evidence; no phone-primary MFA bypass; no paid plan activation in M0 |
| B04 | React Native Firebase auth in Expo development builds, Firebase JS SDK for web | Selected implementation approach; exact package versions and storage guarantees unverified; engineering | M3b–c; Expo 58/RN 0.88 compatibility, native app verification, credential persistence/process-kill/logout/revocation, native MFA and recovery must pass before privileged mobile access |
| B05 | Same-origin cookie sessions for web, ID tokens for mobile; recent auth <=5 minutes for session exchange/sensitive actions; proposed 8-hour staff cookie | Proposed security defaults; engineering + product | M3; verify Firebase expiry bounds, revocation and CSRF; cookie expiry requires sign-in, never pretend it is an ID token |
| B06 | Palito account/membership status checked per protected request; revocation checks for sensitive actions; no public admin bootstrap | Selected security boundary; engineering | M3; controlled one-time audited initial admin; stale claims do not retain access |
| B07 | No-charge healthcare pilot until verified payments exist | Proposed product default; product owner | M4; if declined, paid booking remains disabled until M6 |
| B08 | Bank/insurer org boundaries, staff invitation/approval, case assignment and maker/checker separation | Unresolved; product + each partner | Before M6/M7 approval paths; roles alone cannot grant cross-org access |
| B09 | Independent valuation authority, expiry and reassessment policy; 70% cap confirmed in SRS pp.33–34 | Cap confirmed; valuation process unresolved; bank + product | M6; farmer estimate cannot set approved value |
| B10 | Interest method/rate/fees, installment dates, rounding, allocation, grace/default/early settlement | Unresolved; bank + product | M6 sandbox can use explicit zero-interest/zero-fee synthetic terms, calendar-month schedules with final exact remainder, principal-only allocation and manual reviewed grace; draft defaults require approval before M6, never production terms |
| B11 | Coverage at incident date, waiting periods, renewals, illness limits, appeals, partial payout and eligible debt | Unresolved; insurer + product | M7; use synthetic policies, manual review and simulated payout only; no inferred real eligibility |
| B12 | Auto-approval, 89%/60-second claim decision, 48-hour settlement, 24-hour loan disbursement, 87% AI accuracy | SRS aspirations, not achieved promises; insurer/bank/clinical owner | M7–M10; no automated real-money decision without validated evidence and approved policy |
| B13 | Private storage, payment, SMS/push, video, AI/weather provider; region, budget and retention | Unselected; product + engineering + partners | Before dependent M4–8 adapter; no invented successful integrations |
| B14 | Clinical data disclosure to banks/insurers, care relationship duration, consent withdrawal/ownership transfer | Minimum projections selected; exact fields/retention unresolved; product + vets + partners | Before clinical sharing in M4; deny unapproved fields. No insurer clinical notification without permitted relationship/consent |
| B15 | Device protocol, species thresholds, sampling tolerance, provenance, transfer and alert recipient coverage | Unresolved; device + veterinary owner | M8a; proposed event-time ingestion and tolerance-aware coverage; no guessed clinical threshold |
| B16 | Blockchain health records, external credit score, regulatory reports, milk-source repayment and weather evidence | Explicitly retained as SRS gaps; product/partners choose evidence and scope | See traceability SRS-GAP rows; PostgreSQL audit history must not be called blockchain verification |
| B17 | Lower-end Android target, supported iOS scope, expected workload, recovery budget | Proposed workload: 100 farms x 5 animals, 10 staff + 20 farmer concurrent sessions; not a capacity claim; product | Confirm before M9 load/device plan. 500-device telemetry assumes 5-minute samples only as a sizing placeholder, not a clinical requirement |
| B18 | Read p95 <=500ms, write p95 <=800ms excluding provider time; queue start <=60s; candidate RPO 1h/RTO 4h | Proposed targets at B17 workload; engineering/product | M9/M10; measure realistic fixtures and restore; budget may change recovery target |
| B19 | PR #1 backend guidance reviewed at head 859a3445b9adc59edd66b8c88e021d67fabf5d8c; adopt on M0 branch with YAML metadata | Adopted repository guidance; original PR remains unmerged | No external tools installed by this file. Direct AGENTS link is fallback; client auto-discovery not claimed |
| B20 | Mobile phase approval recorded in existing plan (2026-11-15), web exists; historical demo decisions remain history | Reconciled; engineering | M0 reviewed; user authorized M1 on 2026-11-15. M1 reviewed; user authorized M2. M3 requires another instruction |

Native SDK choice is a design decision, not a compatibility result. If B04 cannot support staff MFA and secure lifecycle on target devices, privileged native API access stays disabled while the design is revisited; phone-only access must not gain privileged capabilities.

## Verified provider references (2026-11-15)

- [Firebase SMS MFA](https://firebase.google.com/docs/auth/web/multi-factor): Identity Platform, supported primary provider and verified email prerequisites; phone-primary is excluded.
- [Firebase session cookies](https://firebase.google.com/docs/auth/admin/manage-cookies): server session exchange, recent authentication and revocation verification.
- [Expo Firebase guide](https://docs.expo.dev/guides/using-firebase/): native React Native Firebase requires a development build and native configuration. This does not establish this repo's compatibility.
- [Firebase web TOTP](https://firebase.google.com/docs/auth/web/totp-mfa): alternative for later evaluation, not selected or asserted cross-platform compatible.

No Firebase project was inspected or modified. No service account, paid upgrade, live SMS or provider account was configured.

## M1 implementation decisions

B21: Use NestJS 12.5.0 ESM + existing TypeScript 6, the official Express adapter, Pino allowlisted logs and class-validator DTO boundary. `pg` provides a bounded connectivity probe in M1; Prisma/its schema remain M2. The global disabled identity verifier is a deliberate fail-closed boundary, with no mock principal or production bypass.

B22: Local development/CI use PostgreSQL 18.7 with loopback-only development exposure. Development superuser credentials are generated randomly, not committed; separate application/migration roles require M2. The current single-instance limiter is in memory and proxy trust stays false. Shared rate limiting/trusted proxy design precedes replication or internet deployment.

B23: Replace web typecheck-only lint with official Next.js ESLint; fix existing findings without disabling rules. Generate Next.js route types during typecheck and untrack `.next` output. Use existing Node test runner + Nest testing utilities and Supertest for the backend, preserving current frontend Jest/Node tests.

## M2 implementation decisions

B24: Pin Prisma CLI/client/pg adapter together at stable 7.10.1; generated ESM client is ignored and rebuilt explicitly. Use the private `palito` schema, administrator-provisioned btree_gist, and hand-reviewed SQL for constraints/triggers/grants. The migration role owns this schema but does not receive database-wide CREATE. Published migrations are immutable; later changes get a new migration.

B25: Keep appointment/valuation owner fields as historical snapshots validated at creation. Current animal farm/owner changes preserve prior clinical and financial evidence. Actual transfer authorization/consent/collateral checks remain future services. Clinical records and ownership events are append-only; prescriptions are editable only before signing. Role status/MFA/relationship authorization remains M3/M4 rather than a claimed RLS implementation.

B26: Preserve acres as the farm area unit because the existing mobile form explicitly labels acres. Store exact acres/weight decimals and date-only births; BDT money uses BIGINT minor units with canonical string JSON and explicit whole-BDT x100 conversion. No production financial terms or vaccination thresholds are inferred.

B27: Local bootstrap only, with separate distinct random administrator/migrator/runtime secrets; application development/production startup requires runtime username, while CLI migration URL requires migrator username. Synthetic seed is explicit, local-only, transaction/idempotency guarded and never runs on startup/install/migrate. It creates no administrator membership, working Firebase credential, verified vet or approved valuation.

## M3 engineering checkpoint

B28: User authorized M3 on 2026-11-15. Implement official Firebase Admin verification and database-owned identity mapping; default auth disabled, emulator loopback/demo-only, live project/ADC explicitly configured. UID is the only link key. Public phone onboarding creates a farmer account without privileged membership.

B29: Use an eight-hour HttpOnly Secure SameSite Strict Firebase cookie plus a database hash registry for immediate current-session revocation, exact origin and random double-submit CSRF. Firebase browser persistence is memory-only and SDK sign-out follows exchange. Native bearer calls refresh through the native SDK; no refresh token is copied to demo storage.

B30: Staff contexts require current approved organization/membership, verified email/password primary and recent SMS MFA; vet credentials must also be verified. No staff mutation capability is exposed. Invitation/approval audit, initial admin, MFA enrollment/recovery UI, phone recovery and native provider/device verification remain incomplete M3 gates. B03/B05 have not been represented as user-approved production policy. No live project or paid Identity Platform activation occurred.

## M3 completion update

The user explicitly requested completion of M3. B03/B05 are implemented as conservative engineering defaults: verified email/password plus recent SMS MFA, reviewed organization memberships, 48-hour single-use email-bound invitations, eight-hour secure web sessions, and assisted recovery with no automatic factor deletion. The one-time first administrator is an audited offline operator command; concurrent execution is locked. Physical-device and live-provider evidence remains a release gate, not a reason to omit independent software implementation.

B31: PostgreSQL stores an immediate auth-time revocation cutoff alongside nonce-bound web session hashes. All-device logout, verified phone changes and status changes invalidate older ID tokens, even if Firebase valid-since falls in the same second or provider revocation later fails. New sign-in must occur after the cutoff. No durable credential is copied into demo/browser persistence.

B32: Genuine Android compilation exposed the v27 native SDK toolchain mismatch. Pin app/auth together to 26.4.2, with its supported Android BoM 34.18.0 and Apple SDK 12.19.3 defaults. Preserve Expo 58/RN 0.88 and static Apple frameworks; no unsupported BoM downgrade or metadata suppression flags. Web JS/Admin SDK choices are independent and retained. Native compile/physical-device results remain distinct.

## M4 pilot decisions

B36: User authorized M4 after verified M3. Use explicit default-off no-charge pilot (BDT 0), not fabricated paid success. Appointment-based consultations and current-consent patient scope are implemented on both real clients. Paid care/video providers remain their assigned later milestones.

B37: Publish nonoverlapping 30-minute UTC slots within 90 days; display Asia/Dhaka. Fresh verified-vet MFA context and current membership apply to care. Consent care-v1 covers this animal's current passport/history/location/current-owner images until end+72h; withdrawal/cancellation/rejection/transfer revoke subsequent access. Practice species/district/bio are self-reported, distinct from verified credentials.

B38: Private bounded PNG/JPEG byte objects in PostgreSQL are a small-pilot adapter pending managed storage selection. Decode/re-encode, metadata removal, quarantine/hash/finalization and revocable authenticated fetch are implemented; no S3, generic malware scanner or automatic cleanup is claimed. Larger live rollout requires quotas/retention/provider review. Clinical signs/amendments remain relational and append-only, not blockchain. M5 now implements background cleanup for expired PENDING/QUARANTINED objects and worker delivery.

## M5 and M6 sandbox & operations decisions

B39: M5 implements transactional PostgreSQL `outbox_events` polling (`FOR UPDATE SKIP LOCKED`), lease reclamation, exponential retry backoff, dead-letter triage/retry, `notify-v1` preferences, Asia/Dhaka daily reminder adherence, 4-hour overdue escalation suppression, expired unfinalized upload cleanup, and local backup/restore rehearsal. `NOTIFICATION_CHANNEL_MODE` defaults to `'in-app-only'`; `'sandbox'` simulates SMS/push delivery records without contacting telecom SMS or FCM servers and is forbidden in production.

B40: M6 implements the opt-in financial and lending sandbox behind `FINANCE_SANDBOX_ENABLED=true` (503 otherwise) and strictly forbids `FINANCE_SANDBOX_ENABLED=true`, `PAYMENT_PROVIDER=sandbox`, `NOTIFICATION_CHANNEL_MODE=sandbox`, and `SANDBOX_WEBHOOK_SECRET` in `NODE_ENV=production`. Draft lending terms use explicit `termVersion: "sandbox-v1"` (`annualRateBps = 0`, `feeMinor = 0`, 1–24 calendar-month schedules, final-installment remainder, manual bank-staff reviewed grace). Wallet displays explicitly state non-withdrawable sandbox status. Production rates, fees, bank org policies, and live payment providers remain gated by B08–B10 and B13.

B41: M7 implements the insurance and claim settlement sandbox behind `FINANCE_SANDBOX_ENABLED=true` under explicit `termVersion: "ins-sandbox-v1"` / `consentVersion: "ins-sandbox-v1"`. Insurer approval transitions a policy to `APPROVED_AWAITING_PREMIUM`; actual coverage (`ACTIVE`, `[startsAt, endsAt]`) begins only after `POLICY_PREMIUM` payment intent confirmation. Per B11/B12 and SRS-GAP-09, only `DEATH` claims with linked `READY` private evidence files are enabled in sandbox (`CRITICAL_ILLNESS` and repeat illness claims remain disabled pending insurer rules), advisory review (`ADVISORY_CHECK`) never auto-approves payouts, verified vet referral uses time-limited `ClaimReferralGrant`, final approval enforces maker/checker separation (`decidedById` distinct from initiating reviewer/referrer) and marks the animal `DECEASED` (blocking new borrowing or policies), and settlement executes atomic debt-first ledger allocation (`allocateClaimSettlement`).

B42: M8 implements telemetry/alerts, bounded AI triage, participant call tokens & emergencies, prescription-checked commerce, and admin content/exports behind explicit `EXTENSIONS_SANDBOX_ENABLED=true` (`503` when false; forbidden in `DEPLOYMENT_TIER=production`). Device telemetry authenticates solely via `X-Palito-Device-Secret`, `sessionEpoch`, monotonic `sequenceNumber`, and bounded event-time window (`validateTelemetryWindow`). AI enforces explicit voice transcript confirmation (`transcriptConfirmed=true`), prompt sanitization (`sanitizeAiPrompt`), 20/day budget, and zero autonomous clinical/financial authority. Fulfillment transitions (`PACKED -> SHIPPED -> DELIVERED`) require `ADMIN` role (`403` for farmers). Real hardware/LLM/WebRTC providers and device QA remain gated by B13, B15, B17, and B18.

M23 veterinary advisory uses OpenAI under a separate, disabled-by-default provider switch. Consent is per request. The model selects a priority and enumerated observation topics. Palito renders those categories as fixed Bangla or English guidance with a veterinarian contact path. The worker sends each request once and PostgreSQL preserves consent and terminal status while clearing the input text. Approval of the clinical copy, model, account budget and provider data controls is part of release acceptance.

M23 video consultations use LiveKit Cloud so Palito can revoke existing credentials when care consent ends. Join credentials identify one of two room seats and are valid for up to one minute. Cancellation, rescheduling, completion and consent withdrawal close the room transactionally. The worker removes both participants using the provider's revocation cutoff. Admission opens five minutes before a scheduled video visit and remains open for up to five minutes after it ends while the appointment and consent remain active.

M23 private storage preserves B38's existing upload and access contract. The worker verifies every object before PostgreSQL replaces the inline bytes with its location. The rollout starts in PostgreSQL mode and enables new promotion and existing-file backfill separately. Reads use the authenticated application to enforce current access. The hosted bucket, recovery retention and provider acceptance remain release decisions.

M23 physical sensors use the `palito-https-v1` contract. An MFA-verified operator enrolls the sensor, and the animal owner redeems a separate one-time pairing code. PostgreSQL scopes each measurement to its pairing and commits a workspace revision with it. Battery maintenance uses a 15% threshold. The compatible sensor and firmware, clinical thresholds, veterinarian access consent, and use in insurance reviews remain open under B15. [Sensor setup and recovery](runbook.md#physical-livestock-sensors)

M23 mobile push extends the existing Expo adapter. Production configuration requires an approved project, authenticated accounts and a server access token. Tickets, receipt states and the registration that received each send remain in PostgreSQL. The operations workspace reports service handoff separately from the required physical-phone test. The connected preferences screen exposes available channels and preserves any saved SMS preference until an SMS provider is approved. [Mobile push setup](runbook.md#mobile-push-notifications)

B43: M10 introduces explicit `DEPLOYMENT_TIER` separation (`development | test | staging | production`) in `config.ts` and `deployment-preflight.ts`. Under `NODE_ENV=production`, `DEPLOYMENT_TIER=staging` requires `HTTPS` origins, `palito_runtime` database role, `sslmode=verify-full`, `AUTH_MODE=firebase` (non-`demo-` project ID), and forbids `SWAGGER_ENABLED` or `FIREBASE_AUTH_EMULATOR_HOST`, while permitting explicit opt-in staged pilot switches (`HEALTHCARE_NO_CHARGE_PILOT`, `FINANCE_SANDBOX_ENABLED`, `EXTENSIONS_SANDBOX_ENABLED`). `DEPLOYMENT_TIER=production` strictly forbids all sandbox, emulator, and Swagger switches. `verifyMigrationHistory` enforces an immutable `SHA-256` manifest across all 9 migrations and blocks destructive DDL or `_prisma_migrations` grants to `palito_runtime`. `evaluatePilotOperationalHealth` classifies live outbox/ledger states into `OK`, `WARNING`, or `ROLLBACK_REQUIRED`.
