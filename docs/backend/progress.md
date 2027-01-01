# Platform polish, universal voice typing & design system update · 2027-01-01

- **Universal Gemini Voice Typing (`POST /api/v1/ai/transcribe`) & Mobile/Web TTS (`GET /api/v1/tts`):** Replaced browser-only `SpeechRecognition` and dev-build-only `expo-speech-recognition` with universal `MediaRecorder` (Web) and `expo-audio` (Mobile / Expo Go) recording uploaded to an authenticated, rate-limited, in-memory-only Gemini transcription endpoint (`store: false`, max `2 MiB`, `150/day` quota, Bangladesh 64-district + livestock vocabulary, smart numeric/district/farm-name cleanup). Added voice typing to Urgent Visit symptoms and inline AI Farm Assistant composers on both clients. Verified live against Gemini with `help.wav`, 65/65 backend tests, 46/46 mobile Jest tests, and Playwright `MediaRecorder` E2E at `360px` and `1280px`.
- **Removed Local Partnerships / Investment Feature:** Removed all `/partnerships` and `/investors` endpoints, DTOs, `PARTNERSHIPS_ENABLED` config flag, collateral checks, sync topics, shared `CareWorkspace.partnerships()` flows, and UI entries while preserving the immutable 27-migration SHA-256 manifest without destructive DDL.
- **Deep Riverine Pine-Teal + Mineral Stone Color System (`@palito/shared/colors`):** Replaced generic Tailwind `green-700` (`#15803D`) + `slate` defaults across Web (`globals.css`, 37+ components) and Mobile (`theme/index.ts`, `app.json`) with WCAG AA/AAA-verified Deep Riverine Pine-Teal (`#1B5E52` / `#13483F` / `#0C302A`) and Mineral Stone (`#F6F7F6` / `#17211F` / `#61706D`), validated via automated contrast tests and live rendered desktop/login screenshots.
- **Developer Font Presets, Unified Mobile Auth & Copy Hygiene:** Added developer-configurable Bengali/English font presets (`@palito/shared/typography`), unified auto-detect phone/email/staff sign-in on mobile, admin panel parity across web and mobile, auto-rebuilding `scripts/start-palito.ps1`, and user-facing copy cleanup removing raw HTTP status codes and technical jargon.

# Web and mobile workflow review · 2026-12-28

**Release remains on hold.** The [review by role](ui-workflow-review.md) distinguishes local checks from the remaining provider, partner, accessibility and physical-device work.

The full workspace test run passed 175 checks across mobile (38), web (3), shared workflows (79) and the backend (55). Workspace type checking and lint passed. These counts include isolated legacy tests. The separate integration run below used local services.

**Inbox & support** is available directly from the account page on both clients. The inbox uses the signed-in recipient's records and works without a farm, finance or administration workspace. It includes message filters, read status, notification preferences and private support history. Opening a message loads the authorized record before marking it read. The mobile notification handler opens the inbox without forwarding a record ID or accepting a URL. The component test covers app launch, repeat events, unrelated links and listener cleanup. It uses a test substitute for native module loading. Physical notification handoff still needs verification.

Support replies now queue one notification in the same database transaction. The delivery event excludes both the question and the reply. PostgreSQL checks verified recipient access, concurrent replies, replay and worker delivery. The browser integration exercised the inbox filters, notification settings and a support request that survived reloading. Unavailable records stay unread. Appointment detail reads now run in sequence within one database snapshot. The full integration rerun with warning traces passed without the earlier driver warning.

The signed-in **Profile & language** form now saves through the authenticated API. Farmers can edit their display name. Staff can change the language, and their name stays managed by the organization. The server checks the current account, a version tag and membership history inside the transaction. A duplicate command does not repeat the audit event. The existing user table and workspace revision triggers handle these changes without a schema migration.

In the local Edge scenario, a bearer-authenticated update changed the name and language while the browser had an unsaved draft. The browser detected the conflict within six seconds, preserved the draft and disabled saving. After an explicit reload, the browser saved the original details and the bearer-authenticated client read them back. Tests also cover an unrelated account using the wrong tag, invalid locale, disallowed fields, restricted staff names, interrupted saves and session changes. The mobile connection-retry screen initially attempted to render a profile before one was available. The editor now mounts only after successful authentication.

The language preference applies to the account greeting, workspace links and new veterinary advisory requests. Existing advice remains in its original language. Some labels still use both languages. Full translation and native accessibility acceptance remain open.

The current PostgreSQL schema declares 83 Prisma models. Migration 24 adds private support requests, final replies and workspace refresh triggers. Migration 23 adds urgent appointment priority and indexes open times. Migration 22 adds farmer consent for a specific bank to assess a particular animal. The owner can withdraw an open request. Assessment consumes that request, and another eligible reviewer must approve the valuation. The previous 23 migrations retain their checksums. Lending, payments, insurance and commerce remain restricted to controlled tests. No real funds moved.

Farmers can request a 30-minute urgent farm visit from a verified vet with an open time starting in the next 15 minutes. The service matches the district and species and rechecks the slot at booking. The interface distinguishes an unaccepted request from a confirmed appointment. The slot window is a development choice based on the existing triage window. Actual clinic coverage, response times and provider delivery remain unverified.

Vets can add consecutive times in Bangladesh local time or withdraw selected open times. PostgreSQL checks cover stale schedule versions, overlap rejection, a withdrawal that includes a booked time and idempotent urgent booking. The browser exercised publishing a local time and withdrawing a consent grant. With two visits for the same animal and vet, a new grant no longer restores access to an earlier withdrawn appointment. The mobile component tests exercised both a vet publishing multiple times and a farmer sending an urgent request.

The retired support screen only set a local success state. The new help form asks permission before sending, shows private history after a reload and excludes messages and replies from automatic voice readback. The administrator can reply once to each request. Users can submit a new request to follow up. The workflow does not contact an external support provider.

The shared care and finance workspaces name the record before consequential actions. Farmers can upload private clinical evidence without replacing the profile photo. Insurer forms use active institutions, eligible evidence, selected vets and Bangladesh incident times. Staff review and decision permissions are checked at the API. The administration workspace includes pending farmer activation and invitation creation by organization. The UI separates approval from request creation and removes one-time codes when hidden. Sensitive credentials stay out of voice readback.

Sign-in now separates farmer and staff verification steps. Phone changes check the active UID and current phone before requesting and applying the replacement. Web confirmation uses the updated bearer credential without the old cookie. Native screens account for safe areas, keyboard insets and longer Bangla labels. Failed revision checks pause editing, and reconnecting does not submit the form.

The web identity administration page now checks access before showing forms, refreshes loaded staff and activation lists, pauses offline edits and clears records on loss of access. Narrow care screens use two columns for navigation. Voice speed, readback preferences and checkbox labels have larger touch targets. Finance requires an explicit server feature grant before and after a request. Unavailable services no longer direct customers to development builds.

All 32 local integration checks passed with zero skips using PostgreSQL 18, the Firebase Auth emulator, Edge and a loopback Moto S3 service. The storage check exercised authorization, an interrupted worker, conditional replay and checksum verification. Earlier runs skipped storage. The browser exercised cancellation and approval of an organization, farmer activation and staff invitations. A missed confirmation and an unreliable one-time code label found in the earlier runs were corrected. The browser verifies the code length and that hiding it removes the field.

A first run caught a PostgreSQL permissions error on support submission. The insert now names only the requester and message columns. PostgreSQL supplies the ID and timestamp. The rerun verified persistence after a browser reload, owner-only history, duplicate submission handling, a single winner for concurrent replies, immutable message and reply text, audit metadata and refresh limited to the requester and operations. Existing grants were preserved.

The new release data check accepted an upgraded database with a linked account and a pending activation. It rejected known sample users and records and detected sandbox finance, products and simulated devices. A separate run of the command-line preflight accepted a clean database, then rejected it after local seeding. The API and worker apply this check before starting in production. See the [rehearsal procedure](runbook.md#check-an-upgraded-database-before-opening-access) for its limits and the required manual reconciliation.

After an earlier server startup timeout, the listener and readiness checks passed in isolation with unchanged deadlines. Integration files now run serially, retaining concurrent booking, collateral and settlement tests within each file. A focused rerun of lending and claim settlement passed without the earlier PostgreSQL driver warning after the related reads were sequenced.

The production web build passed layout and workflow checks at 320, 375 and 1366 CSS pixels using intercepted API responses. These include visible control bounds and labels, sign-in mode changes, a frozen draft during disconnection, reconnect without automatic submission, farm editing, advisory refresh, vet controls and switching organizations. The checks also cover the empty urgent-visit list, a newly available time, the consent form, editable and booked schedule slots, and both support forms. A bank employee without finance access opened a private answer from the unread list and returned to an empty filtered inbox at all three widths. No farm or financial records were requested. A screenshot review found the urgent button below the first screen on phones. The layout now puts the full button within the first 568 CSS pixels at each tested width. The test now runs in CI. The Android and iOS JavaScript exports passed with synthetic native configuration and push enabled. The Next.js and Expo exports passed the retired demo entry point and code scans.

Local PostgreSQL and Firebase Auth emulator results establish local behavior. They do not certify live providers, real subscriber numbers, hosted storage, signed devices, sensor hardware, partner approval or migration of genuine accounts. No cloud resources were deployed.

# Workflow safety and production administration checkpoint

Care, operations and finance forms on both clients now submit against the form instance that supplied their values. Record actions and refresh controls stay disabled while a form is open. Veterinary appointment decisions identify the animal, farmer and visit time and require confirmation. The web identity administration screen clears the staff list and its actions when the organization changes.

User lists, educational publishing, aggregate reports and summary exports use PostgreSQL with both sandbox flags disabled. Publishing, account inspection and exports retain administrator authorization. Live reports omit sandbox-only transaction metrics. Summary export dates use inclusive Bangladesh calendar days.

Farmer sign-in accepts Bangladesh local and international phone formats with Bangla or ASCII digits. The verification step displays the number receiving the code, keeps the number fixed and offers a resend after one minute.

On disposable PostgreSQL 18.7, 26 integration checks passed, including the clean install, upgrade and administration tests. The optional hosted object storage scenario was skipped. The administration case used PostgreSQL runtime permissions and verified sandbox-disabled access, content publication, export filtering and denial to other roles. Provider and physical-device acceptance are separate release requirements.

The workspace suite passed 135 tests. Lint, type checking and the Next.js production build passed. Playwright exercised record editing and organization switching on the production build at 375px and 1366px with intercepted application API responses. Android and iOS JavaScript exports passed with synthetic Firebase and Expo build configuration and push enabled. Both bundles passed the retired demo code check.

# Mobile push checkpoint · 2026-12-28

Migration 21 adds project-scoped Expo registrations and durable receipt states. With mobile push enabled, an opted-in account receives a generic notification with an authenticated inbox entry. The worker records the Expo ticket, checks receipts, retries temporary failures, and scopes token removal to the registration that received the rejected send. Users can revoke a phone or withdraw account-wide consent. The operations workspace reports push receipt outcomes.

There were 26 passing PostgreSQL integration checks, including clean and upgrade installs with 21 migrations and the push lifecycle with intercepted Expo responses. The optional S3 case was skipped in this run. The backup and restore rehearsal matched one mobile registration, five push ticket records, the inbox entry, notification preferences, and the worker attempts. It verified that the runtime role can update receipt state and cannot replace provider ticket IDs.

All 133 workspace tests passed, along with lint, type checking, and the backend and web production builds. Both Android and iOS JavaScript exports contained the push registration flow when exported with push enabled and a synthetic Expo and Firebase build configuration.

The [mobile push runbook](runbook.md#mobile-push-notifications) covers approved Expo configuration and acceptance on physical Android and iOS devices. The local provider tests intercepted HTTP responses and made no live deliveries. Telecom SMS requires a separate approved provider and live acceptance.

# Physical livestock sensor checkpoint · 2026-12-28

Migration 20 adds an independent sensor mode with one-time pairing, revocable gateway credentials and a reporting interval. The animal owner can pair or unpair a device in either client's passport and review received readings, reporting coverage and battery alerts. Devices can recover their last accepted sequence over the HTTPS gateway contract. Physical alerts cover battery maintenance. Sharing with veterinarians and other partners requires separate consent and policy approval.

On disposable PostgreSQL 18.7, the clean install and the upgrade and drift checks passed with 20 migrations. The sensor lifecycle passed in a focused rerun after correcting the fixture to meet the existing livestock tag constraint. It exercised credential separation, authorized pairing, an identical concurrent retry, a changed replay, owner-only synchronization, a battery alert and acknowledgement, disconnect and recovery, ownership transfer, rotation and retirement. The preceding serial run passed the other 24 database integration checks. Its S3-specific case was skipped because no S3 service was configured for that run.

A local backup and restore verified all 20 migration rows, one sensor, two binding records, two readings, one maintenance alert and its outbox and delivery records. The restored snapshot matched the source hashes for those tables and preserved runtime-role restrictions.

The final focused regression passed the physical and existing sandbox telemetry scenarios. It checked that a sandbox read excludes physical data and a legacy device alert is suppressed in physical mode. Across the runs, 25 PostgreSQL integration checks and 132 workspace tests passed. The mobile suite passed when run separately with its existing timeouts. Workspace lint, type checking, and the backend and Next.js production builds passed. The Android and iOS Expo JavaScript exports both contained the sensor pairing screen. Signed mobile builds and physical hardware acceptance remain release gates.

The [sensor runbook](runbook.md#physical-livestock-sensors) records the gateway contract and the required acceptance on a compatible physical sensor. Operator policy, clinical thresholds and approved hardware measurements remain release requirements.

# Private object storage checkpoint · 2026-12-27

Migration 19 adds an immutable object location for finalized private images. Palito keeps verified inline bytes until the worker confirms an S3-compatible copy. Existing PostgreSQL files stay readable and can be promoted with an explicit backfill setting. The application applies the existing access rules to private file downloads, partnership photos and advisory attachments. The default storage remains PostgreSQL while the hosted bucket is selected.

PostgreSQL 18.7 and loopback SeaweedFS 4.59 verified conditional write replay after an interrupted promotion, byte preservation, anonymous read denial, account-scoped downloads and partnership thumbnails. The advisory regression processed a backfilled image with intercepted OpenAI responses. The backup/restore rehearsal matched 19 migration records, restored one inline image and one object reference, checked the referenced object's bytes against its stored SHA-256, and verified the ledger balance and runtime-role restrictions.

All 29 PostgreSQL, Firebase emulator and Edge integration checks passed across the serial run and the focused staff MFA and browser rerun. The listener test passed startup, HTTP readiness and shutdown. The 131 workspace tests passed across the backend, shared, web and mobile test runs. Lint and workspace type checking passed. The dependency audit reported 21 moderate findings and zero high or critical findings.

The deployment and rollback order, configuration and restore rehearsal are in the [private storage runbook](runbook.md#private-object-storage). Approved-host verification and a joint recovery of the PostgreSQL snapshot and bucket data are release requirements.

# Video consultation checkpoint · 2026-12-27

Palito's website and native app can open a LiveKit consultation for the assigned farmer and veterinarian while the video appointment and care consent are active. The browser and app enable the microphone and camera when the participant chooses them. The backend assigns two room identities and short-lived credentials, and the clients check access during the call.

Migration 18 adds the consultation room record. Withdrawal of consent and changes that end the consultation close its room in the care transaction and enqueue provider removal of both participants. A worker also closes expired rooms and rooms that lose eligibility. LiveKit Cloud stays disabled by default.

The serial PostgreSQL, Firebase emulator and Edge integration suite passed 28 checks. The video case verified admission, scoped tokens and durable revocation with intercepted provider administration calls. A checksum-verified LiveKit 1.14.1 server bound to loopback carried synthetic camera and microphone media between two Edge sessions at 375 and 1366 pixels. Leaving and rejoining worked, and both sessions disconnected after the authorization fixture withdrew access. Expo configuration introspection confirmed Android camera and microphone permissions and both iOS purpose strings.

The PostgreSQL restore matched 18 migrations, preserved a closed video room and its pending revocation job, and verified the ledger and runtime access constraints. The npm audit reported zero high or critical findings and 21 moderate entries in the existing glob and minimatch chains, including the added Expo config plugin's dependency on Expo.

Workspace lint, type checking and 131 tests passed. Backend, Next.js and Expo exports passed, including the retired-demo scans and 18-migration preflight. The native JavaScript exports are approximately 3.5 MB on Android and 3.3 MB on iOS, an increase of about 1.2 MB per platform with the media SDK.

LiveKit Cloud eviction, old-token rejection and calls on physical Android and iOS devices remain release checks. [Video runbook](runbook.md#livekit-video-consultations)

# Veterinary advisory checkpoint · 2026-12-27

The authenticated web and mobile care workspaces now support the OpenAI veterinary advisory when explicitly configured. A farmer can review text or dictated signs, or attach an owned animal photo. Each submission requires consent. The worker verifies scope before sending and accepts a limited set of observation categories from OpenAI. Palito displays fixed Bangla or English guidance and a path to a verified veterinarian. The API exposes status and guidance from the account's own records.

Migration 17 adds the advisory queue records and publishes status changes to the existing care revision feed. The database serializes the 20-per-account daily allowance and preserves terminal results. The worker makes one timed provider attempt per request, and terminal states clear the symptom text from the application database. Idempotent retries return the current state of the same request.

The serial PostgreSQL, Firebase emulator and Edge suite passed 27 checks with intercepted OpenAI responses. A separate regression passed for consent, account and photo scope, request-budget concurrency, idempotent replay after completion, provider error and expired leases. The built web client passed the 375 px and 1366 px checks for consent and queued-to-ready sync. The restore rehearsal matched all 17 migration records, queued and completed advisory rows, private file bytes and the balanced ledger fixture.

Workspace lint, type checking and 130 workspace tests passed. Next.js and Expo builds passed, including Android and iOS JavaScript exports. The client artifact scans passed for retired demo routes, and the browser and native bundles contained the advisory flow without OpenAI key identifiers or test keys.

The [advisory runbook](runbook.md#openai-veterinary-advisory) describes the disabled-by-default configuration, failure recovery and release checks. The OpenAI project, model budget, veterinary guidance review, and live provider and physical-device acceptance are pending.

# Account activation and connected dashboards checkpoint · 2026-12-27

An administrator can reserve the existing farmer record after verifying ownership through the support process. A second active platform administrator with MFA approves the request. The farmer supplies the one-time code and verifies the registered phone with Firebase. Activation keeps the existing user ID and related records. The API stores only the code hash. Migration 16 preserves the earlier migration files and prevents reassignment of a linked Firebase UID.

The web and Expo care, finance and operations screens share Palito's branded navigation and record layout. Navigation uses the authenticated profile and server feature switches. The farmer and vet care overviews use account-scoped farms, animals and appointments. Finance remains limited to the existing sandbox gate. Additional role-specific screen ports are tracked in [M21](implementation-plan.md#m17m25-production-development).

With PostgreSQL 18.7, the Firebase Auth emulator and Edge, all 26 integration checks passed. They cover the clean and upgrade migration paths, expired, mismatched and cancelled activation, concurrent one-time redemption, retained farm ownership, account isolation, browser activation, staff MFA and cross-device care refresh. The built Next.js site also passed the responsive farmer and vet smoke checks at 375 and 1366 pixels with controlled API and speech responses.

The local backup and restore used the PostgreSQL 18.7 command-line utilities. It matched all 16 migration records, five identity records, one activation, two farms, two animals, two ownership history rows, one private image, 11 revision counters, an outbox job and a balanced two-leg transaction. It verified private-file read access for the runtime role and denial of migration-history reads and ledger entry deletes. Hosted-tier and nonlocal inputs were rejected before connecting.

Workspace lint and TypeScript checks passed, as did 127 workspace tests (52 backend, 47 shared, 25 mobile and 3 web). The backend build, Next.js build, Expo web export and Android/iOS JavaScript exports passed. The test-tier deployment preflight verified all 16 migration checksums. Scans of the built clients found no retired demo routes or demo repository markers.

The npm dependency audit initially reported two critical and two high findings. Targeted dependency updates cleared both severities while retaining the current Expo and Prisma versions. Prisma's transitive MySQL client uses an explicit override for its patched version. The audit still reports 20 moderate findings associated with the glob and minimatch dependency chains. With the updated lockfile, all 26 integration tests passed again, the patched WebSocket driver passed a loopback connection and message check, and the Next.js and Expo builds passed the browser and artifact checks.

Full release still requires the approved payment gateway and payout rails, approved banking and insurance rules, OpenAI, LiveKit, live OTP, SMS, push and object storage acceptance, physical sensor and Android/iOS checks, and a hosted recovery rehearsal. See [the production development plan](implementation-plan.md#m17m25-production-development) for the remaining scope.

# Cross-device refresh checkpoint · 2026-12-27

Connected web and Expo workspaces now poll an authenticated revision endpoint every three seconds while active. Committed changes reload watched views, and open forms keep their drafts unless access is lost. The server uses account, staff organization and feature scopes to select revisions. Finance still follows the provider gate. Native reconnect retries and browser online events resume refresh without queuing offline writes.

Migration 15 appends PostgreSQL counters without changing the previous 14 migrations. PostgreSQL commits the counters with domain changes and coalesces repeated revisions for the same audience in a transaction. The default sync rate budget is independent of normal API calls. The clean install and upgrade rehearsals passed with all 15 migrations against disposable PostgreSQL 18.7. Integration checks established that revisions coalesce at commit, rollbacks leave them unchanged, and an update remains invisible to a different account.

The final serial integration run passed 26 checks using the Firebase Auth emulator and Edge. It verified that a bearer-authenticated edit appeared in the active web dashboard within five seconds without focus or refresh. The first resource-contended run failed earlier in fixture setup and browser signup. Both checks passed on the serial rerun with improved diagnostics. The native component check also observed a remote farm through polling, and the backend unit checks verified the separate request budget.

Workspace lint and TypeScript checks, backend and Next.js builds, Expo web export, and Android/iOS JavaScript exports passed. Build scans found no retired demo routes or demo repository markers.

Deployment sizing, release credentials, physical-device timing and all other incomplete production milestones still require verification. In particular, this change connects refresh to the existing API screens. The role design migration, secure activation for unlinked accounts, and real AI, video, payment and other provider services remain in the production development plan.

# Production development checkpoint · 2026-12-26

Web and mobile now lead to verified identity. The demo workbench and sample farm are excluded from the application routes. The role design components and test fixtures remain in source for the port to authenticated APIs. Legacy mobile role links open sign-in. Onboarding provisions only a verified farmer UID, handles duplicate signup attempts, and refuses to attach another account with the same contact. Returning farmers use the login flow without posting onboarding. Staff continue to use invitation and MFA. The connected clients respect the server switches for sandbox finance and care extensions.

CI checks retired route names and demo repository markers in Next.js, Expo web, Android and iOS JavaScript bundles. The Android and iOS check uses generated test configuration and checks JavaScript artifacts. Its result does not establish native signing, hardware authentication or live delivery.

The local integration suite passed 25 checks using PostgreSQL 18.7, the Firebase Auth emulator and Edge. It exercised concurrent signup, existing-account login without onboarding, web sessions, MFA, staff permissions, care and the previous provider sandbox workflows. The existing concurrent-query deprecation warning from the PostgreSQL driver appeared during insurance testing. All 14 existing migrations are unchanged. The built Next.js site also passed the browser smoke checks at 375 and 1366 pixels using isolated API and speech fixtures.

Workspace lint and TypeScript checks passed. Test suites passed 51 backend, 42 shared, 23 mobile and 3 web checks. The final mobile suite ran with open-handle detection. The backend and Next.js builds, Expo web export, and Android/iOS JavaScript exports passed. The artifact scans found no retired demo routes or demo repository markers in the inspected builds.

The full [production development plan](implementation-plan.md#m17m25-production-development) is in progress. The designed role screens still need real-data integration, and the current timed refresh has not been replaced with the agreed synchronization endpoint. Audited activation for unlinked accounts, approved provider adapters and partner policy, end-to-end live acceptance and physical-device verification are still required. Cloud deployment follows that work.

# M11–M16 local pilot checkpoint · 2026-12-22

The [livestock pilot](livestock-pilot.md) adds calf registration and growth, vaccination cards, area warnings, offline partnerships and Bangla voice controls. The API and worker flags default off. Migrations 10–14 extend the original nine without changing their contents. Both clients share authenticated workflows. The independent sample at /pilot-demo never sends an alert, registers a device or moves funds.

## Local evidence

- Windows, Node 24.22.3 and a temporary PostgreSQL 18 cluster. Prisma validation, generation, workspace lint, type checking and the backend build passed. The four suites passed 21 mobile, 3 web, 40 shared and 50 backend tests, including the final shared narration regression.
- The serial integration run passed all 21 tests, including upgrade from the first migration, repeat deployment, Prisma schema comparison, new feature workflows and existing lending and insurance coverage. A concurrent run had hit the ten-second API startup deadline. The isolated listener test and serial run both passed without extending that deadline. The PostgreSQL driver emitted a concurrent-query deprecation warning during the insurance scenario.
- All 22 tests in the Firebase emulator schema run passed, including onboarding, revocation, staff invitations, MFA, recovery, private uploads and the authenticated browser journey. Navigation to the staff page initially timed out during Metro bundling. The unchanged test passed in isolation. The database checks overlap with the 21-test run above. No live OTPs were requested.
- The Next build and Expo web export passed. Expo SDK 58 also bundled Android and iOS JavaScript without bytecode on Windows. These exports do not verify native linking or signing. The Edge browser rehearsal used mocked API responses and speech at 375 and 1366 pixels. The outbox test replaced the provider with a local response and checked opt-in, area targeting, duplicate suppression and registration removal.

## Remaining acceptance

Release requires independent device and provider checks. Verify Bangla with native speakers on physical Android and iOS phones, including regional accents, voice availability, intermittent network, denied permissions and silent-mode behavior. Rehearse sign-out and device sharing. Confirm actual provider receipts, background sound and notification taps on approved development builds. Review area authority and partner policy before any public use. No production deployment, payment or live push was attempted. Earlier checkpoint counts below apply only to earlier releases.

# M8, M9 and M10 implementation and pilot readiness checkpoint

## Release verification

- A fresh npm installation, empty PostgreSQL database and Firebase Auth emulator exercised the README setup. After creating a farm through the API, a PostgreSQL restart preserved the record. A second farmer could see only their own farm.
- The browser regression exercises the verified entry and staff MFA, bank and insurer landing pages, administrator-only access, content publication and retry after an API outage. It checks keyboard focus and layout at a 375 px viewport. Native tests check named controls and account access.
- Native sign-in and assistive-technology use on physical devices require a configured development build. The local startup rehearsal used a standalone PostgreSQL server.

## Verified bank, insurer and administration dashboards — 2026-11-21

| Workspace | API and permission |
|---|---|
| Bank loan queues, collateral review, decisions and settlements | `/loans`, `/animals/:id/valuations`, `/animals/:id/collateral-risk`, loan commands and `/loans/:id/settlements`. Bank memberships and organization scope are checked on the API. |
| Insurer applications, policies and claims | `/policies`, `/claims` and underwriting, referral and settlement commands. The API checks insurer organization and review permissions. |
| Administration | `/admin/system-health`, `/admin/outbox/dead-letter`, `/admin/users`, `/staff/organizations`, staff and recovery commands, `/admin/content`, `/admin/audit-events`, `/admin/reports`, and audited summary exports. Administration requires recent MFA. |
| Account and notifications | Verified profile and account security use `/me` and the identity endpoints. User-scoped notifications remain available in **Farm & care**. |

Web and native use the same API and PostgreSQL database. The main entry takes users to verified sign-in. The demo is available from **Try the demo**. Finance and extensions keep their existing sandbox gates.

## Shared farmer and veterinarian dashboard — 2026-11-21

Verified web and native care now share the same API for farms, animal registration, bookings, visits and signed prescriptions. Lists refresh on foreground and every 30 seconds while visible, with manual refresh available. Local demo home screens link to verified care. The API filters the signed prescription list by current ownership or verified veterinary authorship with active patient consent.

## Database setup and verification — 2026-11-21

- The database-first local walkthrough is in the [root README](../../README.md). `npm run db:migrate` loads the ignored backend environment, and `npm run db:seed:local` pairs two sample farms and four sample staff memberships with local Firebase Auth emulator accounts.
- M5 retry preserves attempt history and prevents a reclaimed attempt from overwriting the new lease's result. Lending, insurance and commerce share the wallet spend lock under the restricted database role. M8 immediate coverage uses the next 15 minutes.
- Lint, typecheck, 98 default tests and 24 PostgreSQL plus Firebase emulator integration tests passed locally. The standalone Chromium launch was blocked by the environment's socket policy. No migration changes were needed.
- PostgreSQL is the source of truth for verified care and finance. Role demo previews keep their local stores.

Updated 2026-11-19. Following verified review of Milestones 4–7, Milestones **8 (M8a–M8e extensions)**, **9 (system QA and security remediation)**, and **10 (deployment preparation and controlled pilot readiness)** are implemented and verified locally. All M0–M10 software deliverables in the implementation plan are complete for review. No production deployment/migration, merge, paid activation, real-money transfer, or live OTP/SMS/provider campaign has been executed.

Read [deployment & pilot M10](deployment-pilot-m10.md), [QA & security M9](qa-security-m9.md), and [extensions M8](extensions-m8.md) for actual routes, state machines, SQL invariants, extension sandbox gates, M9 security findings, M10 deployment preflight checks, and the pilot readiness matrix. Prior milestones remain active foundations: [M3 identity](milestone-3-completion-checkpoint.md), [M4 healthcare](healthcare.md), [M5 ops](ops-m5.md), [M6 lending](lending-m6.md), and [M7 insurance](insurance-m7.md).

## Implemented M8, M9 and M10 scope

- **M8 — Controlled feature extensions (`20261115000900_extensions_iot_ai_commerce_content`, `backend/src/extensions/`)**:
  - Explicit opt-in gate (`EXTENSIONS_SANDBOX_ENABLED=true`, default `false` failing closed with `503`; forbidden when `DEPLOYMENT_TIER=production` in [config.ts](../../backend/src/platform/config.ts)).
  - **M8a Telemetry & Alerts**: Device provisioning (`SHA-256` device secret), exclusive active device/animal bindings (`one_active_binding_per_device`, `one_active_binding_per_animal`), unbinding, `@Public()` `X-Palito-Device-Secret` ingestion with `sessionEpoch`/sequence anti-replay and `validateTelemetryWindow` (`+5m`/`-24h`), 7-day summaries, farm dashboard counts, reviewed alerts (`HIGH_TEMPERATURE` `CRITICAL`, `LOW_BATTERY` `WARNING`), and 4-hour worker alert escalation (`sweepAlerts` in [outbox.worker.ts](../../backend/src/ops/outbox.worker.ts)).
  - **M8b Bounded AI**: `POST/GET /ai/requests` (`TEXT`/`VOICE`/`PHOTO`), explicit voice `transcriptConfirmed=true`, `PHOTO` `READY` file ownership check, 20/day budget, hostile override refusal (`sanitizeAiPrompt`), outage fallback (`PROVIDER_OUTAGE_FALLBACK`), uncertainty notice, and `suggestVetHandoff=true`.
  - **M8c Call Tokens & Emergency**: Participant-only `POST /consultations/:id/call-token` (active window + `CareGrant` verification) and `POST/GET /emergency-requests` checked against live verified vet slot availability.
  - **M8d Commerce & Fulfillment**: `POST /admin/products`, `GET /products/:id?`, `GET /me/cart`, `PUT /me/cart/items/:productId`, `POST/GET /orders/:id?`, `POST /orders/:id/cancellation` (stock restore + balanced `ORDER_REFUND` ledger credit), `POST /orders/:id/fulfillment-events` (`ADMIN` only; `403` for farmers), signed-prescription medicine validation & cumulative `maxPerPrescriptionQty` enforcement, and `ORDER_PAYMENT` webhook settlement in [finance.service.ts](../../backend/src/finance/finance.service.ts).
  - **M8e Admin, Content & Exports**: `GET /admin/users`, last-admin suspension prevention in [staff.controller.ts](../../backend/src/identity/staff.controller.ts), `POST/PATCH/publish` `educational_contents` with strict `DRAFT` isolation, `GET /admin/reports`, and audited `SHA-256` expiring exports (`POST /admin/exports`, `GET /admin/exports/:id/download`).
  - **Worker & client surfaces**: Added 6 M8 topics in [ops-math.ts](../../backend/src/ops/ops-math.ts) and M8 `publishedContent`, `aiTriageForm`, and `pharmacyCatalog` panels in `CareWorkspace` ([care.ts](../../frontend/shared/src/care.ts)) without importing `DemoState`.
- **M9 — System QA and security remediation**:
  - Added automated security matrix ([security-matrix.test.ts](../../backend/test/security-matrix.test.ts)), M8 unit/HTTP suite ([extensions.test.ts](../../backend/test/extensions.test.ts)), and M8/M9 PostgreSQL integration scenario ([extensions.scenario.ts](../../backend/test/integration/extensions.scenario.ts) + 9-migration check in [schema.test.ts](../../backend/test/integration/schema.test.ts)).
  - **Remediated `SEC-LOG` finding**: `security-matrix.test.ts` caught that `logger.ts` did not redact M3–M8 `idToken`, `invitationToken`, and `provisioningSecret` fields; expanded `REDACT_PATHS` in [logger.ts](../../backend/src/platform/logger.ts) across sensitive token/secret fields and headers.
- **M10 — Deployment preparation and controlled pilot readiness**:
  - Added `DEPLOYMENT_TIER` separation (`development | test | staging | production`) in [config.ts](../../backend/src/platform/config.ts) with non-secret templates [.env.staging.example](../../backend/.env.staging.example) and [.env.production.example](../../backend/.env.production.example).
  - Implemented [deployment-preflight.ts](../../backend/src/platform/deployment-preflight.ts) and CLI verifier [verify-deployment-preflight.mjs](../../backend/scripts/verify-deployment-preflight.mjs) (`npm run preflight:deploy --workspace @palito/backend`):
    - Enforces least-privilege role separation (`palito_runtime` vs `palito_migrator` with distinct `>=16`-char passwords, `sslmode=verify-full`, non-loopback DB hosts, `HTTPS` origins, `AUTH_MODE=firebase`, and zero `SEED_SYNTHETIC` or leaked `DATABASE_ADMIN_URL` in hosted runtime tiers).
    - Verifies the immutable `SHA-256` manifest (`EXPECTED_MIGRATION_MANIFEST`, `verifyMigrationHistory`) across all 9 migrations and blocks destructive DDL or `_prisma_migrations` grants to `palito_runtime`.
    - Evaluates live operational rollback triggers (`evaluatePilotOperationalHealth` in `GET /api/v1/admin/system-health` via [ops.service.ts](../../backend/src/ops/ops.service.ts)): `UNBALANCED_LEDGER_DETECTED`, `OUTBOX_DEAD_LETTER_NONZERO`, `OUTBOX_STALE_LEASES_DETECTED`, `OUTBOX_BACKLOG_HIGH`, and `WORKER_DISABLED_WITH_PENDING_OUTBOX`.
  - Authored the concrete pilot readiness report in [deployment-pilot-m10.md](deployment-pilot-m10.md) and unit test suite [deployment-preflight.test.ts](../../backend/test/deployment-preflight.test.ts).
- **System & Website Optimizations**:
  - **Next.js caching, viewport & security headers**: Added `poweredByHeader: false`, `reactStrictMode: true`, `experimental.optimizePackageImports` (`['lucide-react', '@palito/shared']`), global security response headers, and `Cache-Control: public, max-age=31536000, immutable` on `/fonts/*` and `/images/*` in [next.config.ts](../../frontend/web/next.config.ts); added exported `viewport` and `<link rel="preload">` tags for `AnekBangla-Regular.ttf` and `AnekBangla-SemiBold.ttf` in [layout.tsx](../../frontend/web/src/app/layout.tsx).
  - **Route code-splitting, Firebase SDK removal & subpath tree-shaking**: Added `"sideEffects": false` and subpath `"exports"` (`"."`, `"./care"`, `"./finance-workspace"`) in [package.json](../../frontend/shared/package.json); created standalone [csrf.ts](../../frontend/web/src/lib/csrf.ts) and updated [care/page.tsx](../../frontend/web/src/app/care/page.tsx) and [finance/page.tsx](../../frontend/web/src/app/finance/page.tsx) to import `csrf` and `@palito/shared/care` / `@palito/shared/finance-workspace` directly (keeping Firebase Auth SDK and `DemoState` fixtures out of `/care` and `/finance`); converted the 6 heavy role feature modules to `next/dynamic` lazy chunks in [registry.tsx](../../frontend/web/src/features/registry.tsx); split `DemoWebAppProvider` inside [web-provider.tsx](../../frontend/web/src/providers/web-provider.tsx) to bypass `createPalitoWebClient()` / demo hydration on `/care`, `/finance`, and `/identity` while memoizing `user` and `WebAppContextValue` on demo routes.
  - **Worker poll overlap guard & clean Jest output**: Added `cycleInFlight` re-entrancy guard to `OutboxWorkerService.startBackgroundLoop` in [outbox.worker.ts](../../backend/src/ops/outbox.worker.ts) and wrapped auth listener teardown notifications in `await act(async () => ...)` in [care.test.tsx](../../frontend/mobile/src/features/care/__tests__/care.test.tsx) and [finance.test.tsx](../../frontend/mobile/src/features/finance/__tests__/finance.test.tsx).

## Verification evidence (executed locally on Node v24.22.3)

- **98 executed unit, HTTP, security matrix, deployment preflight, shared domain, web workflow, and native component tests passed (0 failed, 0 skipped, 0 console errors)**:
  - `@palito/backend`: **50 passed** across 13 compiled test suites (`care.test.js`, `config.test.js`, `data-contracts.test.js`, `deployment-preflight.test.js` [4], `extensions.test.js`, `finance.test.js`, `http.test.js`, `identity.test.js`, `logger.test.js`, `native-config.test.js`, `ops.test.js`, `security-matrix.test.js`, `setup.test.js`).
  - `@palito/shared`: **27 passed** (`care.test.ts` [5], `finance-workspace.test.ts` [4], `invariants.test.ts` [11], `journeys.test.ts` [7]).
  - `@palito/web`: **3 passed** (`src/__tests__/web-workflows.test.ts`).
  - `@palito/mobile`: **18 passed across 6 Jest test suites** (`finance.test.tsx`, `care.test.tsx`, `farmer.test.tsx`, `roles-and-journeys.test.tsx`, `lifecycle.test.tsx`, `navigation.test.ts`) with **0** `act(...)` warnings.
- **Schema, lint, typecheck, deployment preflight CLI, and production builds passed (exit 0)**:
  - `npm run prisma:validate --workspace @palito/backend`, `npm run lint:all` (`@palito/mobile`, `@palito/web`, `@palito/backend` with `--max-warnings=0`), and `npm run typecheck` (`@palito/mobile`, `@palito/web`, `@palito/shared`, `@palito/backend`) all exited `0` after final code edits.
  - `npm run build:backend`, `npm run build:web` (Next.js 16.4.6, 11 routes), `npm run export:web` (`expo export --platform web`, 936 modules), and `node backend/scripts/verify-deployment-preflight.mjs --require-migration-url` (`"ready":true,"tier":"staging","migrationCount":9`) all exited `0`.

## Environment & release boundaries

- **Local PostgreSQL/Docker boundary**: PostgreSQL and Docker are not installed on this local Windows host. All 9 migrations and PostgreSQL integration scenarios (`schema.test.ts`, including `extensions.scenario.ts`, `insurance.scenario.ts`, `finance.scenario.ts`, and `ops.scenario.ts`) plus `backend/scripts/rehearse-backup-restore.mjs` are compiled and typechecked locally against Prisma Client `7.10.1` and execute against `postgres:18.7-alpine` in GitHub Actions CI (`.github/workflows/ci.yml`); they are not claimed as executed locally.
- **Live provider, partner policy & physical-device gates**: See the [M10 pilot readiness matrix](deployment-pilot-m10.md) for the exact separation between implemented/verified software and external prerequisites (`B03`–`B13` partner policies, Bangladesh telecom OTP delivery, live S3/payment/LLM/STT/WebRTC credentials, and physical Android/iOS accessibility testing).
