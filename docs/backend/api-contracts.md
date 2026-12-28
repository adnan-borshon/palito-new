> The authenticated animal, vaccine, warning, investor, device and notification routes are listed under Service contracts in the [livestock pilot guide](livestock-pilot.md).

> Current M3 update (2026-11-15): Firebase identity/session paths and opt-in `/identity` client screens are implemented. M3 software now includes staff invitation/approval, MFA/recovery, verified contact changes, revocation and native configuration; live-provider/device acceptance remains separate. Read [identity checkpoint](identity.md) for exact endpoints, setup, actual tests and provider/device release gates and completed staff/recovery implementation. Earlier milestone descriptions below remain historical or proposed unless superseded there.

# Proposed API contract

Domain contracts remain M0 design. M1 implements only GET `/api/v1/health/live`, GET `/api/v1/health/ready` and development-only GET `/api/openapi.json`, with the common validation/error/request-safeguard boundary; no domain routes/DTOs are implemented. M2 adds the database layer, not additional HTTP endpoints. Prefix `/api/v1`. Methods below complement all command mappings in [command inventory](command-inventory.md) and requirement reads in [traceability](requirements-traceability.md). Exact provider DTOs and financial product fields remain gated by [decisions](decisions.md) before their implementation milestone.

## Editing your account

Read `GET /api/v1/me` before opening the profile form. On either profile PATCH, send the returned `profileTag` unchanged as `If-Match` and use a fresh `Idempotency-Key` for each change. Retries of the same submission reuse its key. The server compares the account and revision under a row lock. HTTP 409 requires reloading the current account before saving another change. Web writes require the current CSRF token. Successful responses return `{ "saved": true }`. Refresh `/me` for the confirmed profile and new tag.

A staff member cannot self-rename through a phone login or expired MFA session. The server checks all institution memberships, recorded credentials and account contacts separately from the active role displayed by the client. The profile edit records a `PROFILE_UPDATED` audit event. It cannot link an account, change a phone number, transfer ownership or grant permissions.

## Support requests

Migration 24 adds a private request and a single final reply. All paths use the authenticated `/api/v1` API. Both writes require `Idempotency-Key` and a nonblank `message` with a maximum of 2,000 characters.

| Method and path | Access and result |
|---|---|
| `POST /me/support-requests` | Derive the sender from the signed-in account. Return the new request ID. |
| `GET /me/support-requests` | Show only the caller's questions and replies, newest first. |
| `GET /me/support-requests/:id` | Open one request for its original sender. Another account receives HTTP 404 even if it is an administrator. |
| `GET /admin/support-requests` | Active platform administrators receive pending requests oldest first, excluding their own. Omit account identifiers and contact details. |
| `POST /admin/support-requests/:id/reply` | Recheck administrator membership. Only one reply can close an open request. A conflicting response receives HTTP 409. Replaying the same command returns its original result. |

Answering a request commits an outbox event in the same transaction. Only the recipient and the reference travel in the payload. Normal inbox and push preferences apply. A push tap opens `/inbox` and never supplies a destination URL or account ID.

Lists accept `limit` and `cursor`. A committed change updates the requester's care revision and the operations revision. Replies appear inside the app. The audit metadata and command results exclude the support text. Automatic voice readback skips the question and answer. Users should keep passwords, one-time codes and financial credentials out of messages. Urgent animal visits use the separate booking workflow.

## Inbox and linked records

Use `GET /notifications?limit=25&newestFirst=true` with optional `unreadOnly=true` and a cursor. Results contain notification IDs, category, title, body, link kind, link ID, creation time and read time. Internal delivery keys stay on the server. Only displayed unread IDs are submitted to `POST /notifications/read`. Newly arrived messages outside those IDs remain unread.

The clients accept known link kinds with a valid UUID. `GET /appointments/:id` rechecks the specific visit grant and returns the patient name, tag, clinician name and consent status. `GET /reminders/:id` requires both reminder and current animal ownership. The inbox also opens the authorized prescription, animal passport or support request. Area and sensor alerts open their respective permitted lists. If a record is no longer available, a failed detail read leaves the notice unread. The recipient can still mark it read manually.

## Cross-device workspace refresh

Authenticated `GET /api/v1/sync/revisions` accepts `workspace=care`, `workspace=finance` or `workspace=operations`. The response contains the caller's `userId` and two opaque strings, `access` and `revision`. The endpoint does not accept account IDs, organization IDs or subscription filters. It uses the same authentication guard as the working screens. Operations requires an active administrator context. Finance remains subject to the existing sandbox gate.

The API uses PostgreSQL revisions scoped to the owner, relevant staff organization, authorized area or published catalog. The revision changes at commit. Rollbacks leave it unchanged. The access string changes when effective memberships or care grants change so clients can discard sensitive data and reopen under current permissions. The existing APIs still enforce permissions and supply the data. Both strings are meant for equality checks only. `SYNC_RATE_LIMIT_MAX` bounds sync probes separately from the interactive request budget. Size the deployed proxy and service limits together for the expected number of foreground sessions.

A foreground client normally probes every three seconds. Changed revisions reload the active list or passport. Edits in progress defer the reload, and revoked access clears the workspace. A full refresh runs every 30 seconds on watched views to account for time-based changes or views backed by additional data. Web reconnect requests a refresh. Mobile retries failed probes while active and reloads on foreground. Mutations still go directly to the API with the existing version and idempotency rules.

## Farmer account activation

- Platform administrators with current MFA can provision a pending farmer with POST /staff/unlinked-farmers. Allowed fields are displayName, phone and locale. GET /staff/unlinked-farmers lets the same administrators select recent pending records by name and phone suffix.
- GET and POST /staff/farmer-activations list recent requests and create a request for a pending account. A request takes userId and caseReference. Listings expose the phone suffix and the activation status.
- POST /staff/farmer-activations/:id/approve requires a different administrator and returns activationCode once. POST /staff/farmer-activations/:id/cancel invalidates an unused request.
- POST /onboarding/activate accepts activationCode and idToken from a recent Firebase phone sign-in. The verified phone, unlinked pending account, current administrator approvals and unused code must match before access is granted. The web then exchanges the verified token for its regular session cookie. The mobile app uses the verified Firebase token as usual.
- POST /me/contact-check accepts a recent phone idToken and optionally newPhone. It checks the signed-in UID and current contact. The client calls it again before committing the provider change. POST /me/verified-contact consumes proof of the new Firebase phone for the same UID. See [contact changes](identity.md#change-a-farmer-phone-number).
- GET /banks and GET /insurers list eligible institutions in the finance sandbox. POST /valuation-requests records the owner's consent to one assessment by one bank. See the [lending endpoints](lending-m6.md) for withdrawal, scope and approval.

## Common rules

- Allowlist DTO fields and reject unknown fields; never accept a client role/owner/org as authority. A referenced farm/organization is checked against server memberships.
- Path IDs are UUIDs. Lists use opaque `cursor`, `limit` default 25/max 100, allowlisted filters, stable `(createdAt,id)` sort and `{items,nextCursor}`. Scope before filtering/counting/pagination.
- Successful resource responses expose only approved fields. Errors use `{error:{code,message,requestId,details?}}`; safe field validation only, no SQL/provider/stack/token disclosure. UI localizes stable codes into Bangla/English.
- Codes/status: `VALIDATION` 400; `UNAUTHENTICATED` 401; `FORBIDDEN` 403; `NOT_FOUND` 404 (use consistently for inaccessible object IDs); `CONFLICT`/`VERSION_CONFLICT`/`IDEMPOTENCY_MISMATCH` 409; `RATE_LIMITED` 429; `DEPENDENCY_UNAVAILABLE` 503. Unexpected faults use safe 500 + correlation ID.
- Every protected request rechecks account/membership. Privileged/sensitive operations require verified MFA and recent auth. Cookies require CSRF and origin validation for unsafe methods. Mobile uses `Authorization: Bearer <Firebase ID token>`.
- Versioned mutable resources expose integer `version` and require `If-Match` on PATCH/state transitions. Reject stale writes with 409; policy/valuation/clinical immutable versions cannot be overwritten.
- Domain creation/state-change commands use `Idempotency-Key` (session exchange/logout follow separate CSRF and identity lifecycle semantics); financial mutations require a durable client intent and key across retries/restarts. Bind stored result to actor, operation and canonical payload in the transaction; same key/different payload -> 409. Define retention against provider retry/reconciliation horizon before M6; never expire a pending financial intent simply on a short TTL.
- Money is `{currency:"BDT",amountMinor:"12345"}`. Date-only births, UTC event instants and Asia/Dhaka display follow architecture. Server generates IDs, financial state, timestamps and actor fields.

## Identity and first healthcare workflow DTOs

`text(n)` below means trimmed nonempty text with maximum length n, validated at runtime. Proposed caps should be reviewed when implementing M1/M4. Request body maximum is 256 KiB for ordinary JSON; file bytes use the separate limited upload path. No blanket whole-state payload.

| Method / path | Request fields (allowlist) | Response / authorization |
|---|---|---|
| POST /sessions | `idToken`, CSRF token/header; no role or UID field | Web only; verify expected Firebase project, recent auth <=5min and origin; issue Secure/HttpOnly/SameSite cookie, return minimal principal; clear browser Firebase auth persistence |
| DELETE /sessions/current | CSRF header for web; explicit current-session semantics | Clear/revoke current session; logout-all is separate recent-auth action; mobile SDK signs out and clears private cache |
| GET /me | None | Palito ID, allowed profile, account status, approved capabilities and onboarding progress; never all users |
| GET /me/memberships | Bounded pagination | Active approved membership contexts only; changing UI context grants nothing |
| PATCH /me | `displayName` (1–120 characters) and `locale` (`bn` or `en`) | Current farmer with `profile:rename` only. Farm district and account contact information have separate workflows. |
| PATCH /me/preferences | `locale` (`bn` or `en`) | Signed-in account, including staff. Only the language changes. |
| PATCH /me/notification-preferences | Allowed channel booleans and explicit consent version | Self; product-defined urgent operational messages handled separately |
| POST /farms | `name:text(120)`, `district:text(120)`, `address:text(500)`, `size` positive exact decimal in acres (maps to `areaAcres`) | Create farm/membership for principal; unit documented; return ID/version |
| PATCH /farms/:id | Same editable fields, `If-Match` | F; cannot change ownership by body field |
| POST /animals | `farmId`, `name:text(120)`, allowed `species`, `breed:text(120)`, allowed `sex`, `birthDate`, positive bounded `weightKg`, optional `tag:text(80)`, `estimate:Money`, optional authorized `photoFileId` | F; unique stable identity; estimate distinct from verified value; no healthScore/status/approvedValue accepted |
| PATCH /animals/:id | Same editable attributes except farm transfer, `If-Match` | F; identity/ownership/clinical/encumbrance fields immutable through generic edit |
| POST /animals/:id/archive | `reason:text(1000)`, `If-Match` | F; dependent record checks and audit; no hard deletion of history |
| GET /animals/:id/passport | Authorized scope; no `includeAll` | F/V clinical projections; B approved collateral summary; I permitted coverage evidence; unapproved disclosure fields absent |
| POST /animals/:id/observations | Allowed observation kind, `title:{bn,en}`, `note:text(4000)`, optional future `nextDueAt`, authorized `fileIds[]` | F labels farmer observation; cannot impersonate prescriber/sign clinical entries |
| GET /vets/me/availability | Optional UTC `after` from `nextAfter`, up to 100 slots per page | Verified vet sees their schedule version, open times and bookings |
| PATCH /vets/me/availability | `action` of `add` or `withdraw`, 1–64 UTC starts in `startsAt`, `If-Match`, `Idempotency-Key` | Verified vet edits selected times only. Stale versions, overlaps and attempts to withdraw booked times fail atomically |
| PUT /vets/me/availability | `startsAt` with up to 64 UTC instants, `If-Match`, `Idempotency-Key` | Existing full replacement of open times preserves booked slots |
| GET /animals/:id/urgent-slots | Returns `windowMinutes` and up to 25 matching slot IDs, times, vet names and districts | Current owner of an active animal. Match verified clinic vets by district, species and open start within 15 minutes |
| POST /appointments | `animalId`, `slotId`, `mode`, `reason`, `consent: true`, `consentVersion: care-v1`, optional `urgent`, `Idempotency-Key` | Owner. Booking requires `features.appointmentBooking`. Urgent requests require an in-person visit and a fresh slot match inside the booking transaction |
| GET /appointments | Paginated visits including `urgent`, `vetName` and `consentActive` | Current owner or assigned vet with an active grant for that visit |
| POST /appointments/:id/decision | `decision` of `accept` or `reject`, required `note`, `If-Match` | Assigned vet with current appointment consent. Urgent acceptance must precede the end of the visit window |
| POST /appointments/:id/cancellation | `reason:text(1000)`, `If-Match` | F/assigned V under agreed cancellation policy; transaction releases slot and emits event |
| POST /appointments/:id/reschedule | `slotId`, `consent: true`, `If-Match` | Owner with active consent. The new time must belong to the same vet. It requires fresh acceptance and returns to regular priority |
| POST /appointments/:id/consultations | `If-Match` | Assigned verified V; start only accepted appointment; return consultation ID |
| POST /consultations/:id/completion | `diagnosis:text(4000)`, `advice:text(4000)`, bounded `medicines[]:{medicineId?,name,dose,frequency,days}`, `If-Match` | V signs; validate prescription items/duration; atomic history+prescription+reminder intent+audit+outbox |
| POST /records/:id/amendments | `reason:text(1000)`, corrected allowlisted clinical content, reference version | Authorized author/clinical reviewer under policy; preserve original signed version |
| PATCH /reminders/:id | `enabled:boolean`, `If-Match` | F; per-animal/per-recipient ownership |
| POST /reminders/:id/adherence-events | `localDate`, `status:"taken"\|"skipped"` | F; unique reminder/date/status policy; records observation, not provider prescription |
| POST /notifications/read | Bounded `ids[]` or `readBefore` cutoff; no recipient ID | Scope to current recipient, including bulk mutation |
| POST /files/uploads | `purpose`, `contentType`, bounded `sizeBytes`, `recordType`, `recordId` | Check record permission; return upload ID and expiring private upload grant; no public bucket |
| POST /files/:id/completion | Uploaded hash/metadata to verify, not trusted client `verified:true` | Quarantine until server content/size/type checks; reject purpose/owner mismatch |
| GET /files/:id/download | None | Reauthorize current record relationship; short-lived URL or stream; no permission inherited from guessing file ID |

## Read projections and planned extension methods

| Family | Proposed reads / bounded actions | First delivery |
|---|---|---|
| Livestock | GET /farms, /farms/:id/summary, /animals, /animals/:id, /animals/:id/records, /animals/:id/files | M4 |
| Care | GET /vets, /vets/:id, /vets/:id/slots, /appointments, /appointments/:id, /consultations/:id, /prescriptions, /prescriptions/:id, /reminders | M4/5 |
| Signed prescription list | GET /prescriptions?limit=&cursor= | Current animal owners and verified authors with active patient consent. Lists return animal name, tag, signing time and prescription ID. |
| Inbox/content | GET /notifications, /content (published only), /content/:id | M5/M8e |
| Lending/money | GET /loans, /loans/:id, /loans/:id/installments, /animals/:id/collateral-eligibility, /me/wallet, /payments, /payments/:id; POST /valuations, /loans; methods in command inventory | M6; accepted rate/terms/rounding DTOs require B08–10 |
| Insurance | GET /policies, /policies/:id, /claims, /claims/:id; renewal, referral, opinion, decision and settlement methods in command inventory | M7; coverage/incident/appeal DTOs require B11 |
| Telemetry | `GET /animals/:id/telemetry`, `/alerts`, `/alerts/:id`; device binding and credential management; `GET /devices/:id/session` and `POST /devices/:id/telemetry` use the device credential | M23 uses the [versioned sensor contract](runbook.md#physical-livestock-sensors). Hardware acceptance and clinical policies remain under B15. |
| AI/emergency/calls | POST /ai/requests, /emergency-requests, /consultations/:id/call-token | M8b/c; authorized animal/file inputs and participant/provider contracts |
| Commerce | GET /products, /products/:id, /me/cart, /orders, /orders/:id; cart/order/fulfillment methods in command inventory | M8d; server price, stock, dispensing/refund and provider policy |
| Admin | GET /admin/users, /admin/system-health, /admin/audit-events, /admin/reports; POST /admin/exports, /admin/users/:id/status-decisions, /organizations/:id/invitations, /organizations/:id/membership-decisions; POST/PATCH /content, POST publication | M3/M8e; explicit capability, scoped audit/export |
| Providers | POST /provider-webhooks/:provider | M6 onward; signature and amount/currency/recipient validation, event deduplication; no user session substitutes for provider trust |

Any method not listed remains denied until its feature contract is reviewed. No generic `/commands` endpoint and no global role overwrite route.

## Actual M4–M9 contracts

See [healthcare](healthcare.md), [ops M5](ops-m5.md), [lending M6](lending-m6.md), [insurance M7](insurance-m7.md), [extensions M8](extensions-m8.md), and [QA & security M9](qa-security-m9.md) for implemented M4–M9 DTOs, headers (`Idempotency-Key`, `If-Match`, `X-Palito-Signature`, `X-Palito-Device-Secret`), consent/permission rules, outbox recovery, financial/extension sandboxes, and security matrix checks; [progress](progress.md) records actual checks. `HEALTHCARE_NO_CHARGE_PILOT=true`, `FINANCE_SANDBOX_ENABLED=true`, and `EXTENSIONS_SANDBOX_ENABLED=true` are explicit opt-in development/staging choices forbidden in production. Apply migrations 1–9 only to authorized development/test databases using the migration role. Stop for review before M10.
