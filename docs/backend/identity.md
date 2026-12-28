# M3 identity implementation

The API checks Firebase identity, account status and current database memberships. Both clients separate farmer signup, sign-in and activation. Staff verify an invited email, enroll or complete phone MFA and accept an invitation before entering the approved workspace. Administrative approval and vet credentials remain separate from sign-in.

Use the [operator runbook](m3-operator-runbook.md) for exact setup, roles, recovery support procedure and live-device acceptance. Actual test evidence is in [progress](progress.md). The initial incomplete M3 checkpoint is preserved separately and is historical.

## Change a farmer phone number

From a signed-in account, open **Account security**. The website asks for a fresh challenge to the current phone. The native app uses the existing Firebase user and requires a recent sign-in. Both clients check the new number before sending the second SMS and again before applying it. A rejected check leaves the old number in place.

The API checks the current Firebase UID, recent phone authentication and the registered phone in `POST /me/contact-check`. A number reserved by another account or already in use cannot be selected. After Firebase verifies the replacement, `POST /me/verified-contact` takes the new verified phone from Firebase. The website sends the fresh bearer token without a cookie for this step. The database transaction updates the contact, invalidates existing sessions, removes push registrations and records the audit event. The API also requests Firebase token revocation.

If Firebase accepted a change and the confirmation failed, retry synchronization from the same screen. If reauthentication is required, sign in with the new number and contact support to check the linked account. An assisted recovery request opens a review and leaves the contact unchanged.

## Activate an existing farmer account

On the website or phone, choose **Administration → Users & access → Farmer account activation**. This opens the pending farmers and review queue. Staff invitations are under **Staff organizations → View staff → Invite staff**. The organization determines the staff role. The separate website identity administration page also supports these actions.

One-time codes appear for up to two minutes. Use the approved private delivery channel while the code is visible. A hidden code cannot be redisplayed. Hiding a code does not revoke it. Cancel an unused farmer activation before issuing a replacement.

Farmer records without a sign-in have a pending Palito account with a reserved Bangladesh phone number and a null Firebase UID. They can hold genuine records under that account ID. The normal signup path rejects a phone already reserved by one of these accounts. The activation path preserves the Palito account ID and all records attached to it.

1. Open **Identity administration → Farmer account activation** after staff MFA. Use a pending account's ID from the verified import or reserve a pending account in this panel. Review the ownership evidence and registered phone using your organization's approved support process. Keep the evidence in the support system and provide only its case reference in Palito.
2. Request activation. A second platform administrator signs in with MFA, checks the case, and approves. A request expires after 48 hours. Approval returns a 24-hour one-time code, stored in Palito only as a digest. Pass the code through the verified private support channel. Staff can cancel an unused code and start a new request if needed.
3. The farmer chooses **Activate existing account** on the website or mobile app, enters the code, and verifies the registered phone through Firebase OTP. Palito attaches the verified Firebase UID to the pending account and consumes the code in the same transaction. Future sign-ins use the ordinary farmer login. The audit shows provisioning, requests, approvals, cancellation or activation without recording the code.

Activation is for pending farmer records. Resolve disputes and linked-account recovery through the appropriate support process. Existing linked Firebase IDs are immutable, and an account with staff memberships or vet credentials cannot be activated through this flow. Apply migration 16 to an approved database as part of a release. It leaves prior records and Firebase IDs unchanged.


## Authority and account boundaries

Only Firebase's verified UID maps to a Palito account. Client roles, organization claims, phone/email matches and demo controls never grant authority or merge identities. Every protected request checks current account and active organization/membership state. Staff/admin authority requires verified email, password primary, recent SMS MFA and, for vet context, separately verified professional credentials. Phone-primary login cannot acquire staff authority. Initial administrator creation is an offline, default-dry-run, one-time advisory-locked operator command; no public bootstrap or privileged seed exists.

Invitations are random, hash-only, verified-email-bound, 48-hour grants from an approved platform administrator into a matching active organization. Acceptance rechecks issuer, target, expiry, organization and current UID status, consumes atomically and audits the result. Vets remain pending until reviewed by another administrator. Admin operations and recovery decisions produce append-only audit rows. Recovery self-review and repeated review are denied. No clinical or financial capability follows from a staff role in M3.

## Sessions and sensitive actions

The backend verifies Firebase ID/session tokens through the official Admin SDK with revocation/project/issuer/expiry/subject checks. Auth defaults disabled. Emulator mode requires a loopback demo-* project and nonproduction configuration; live mode rejects emulator configuration. Public auth endpoints have additional per-IP abuse limits; provider-side SMS quotas/region/budget controls remain mandatory before live activation.

Web uses 8-hour Secure/HttpOnly/SameSite Strict __Host cookies, a random per-login nonce and a PostgreSQL hash registry. Same-second Firebase JWT reuse cannot revive an old session. Unsafe cookie actions require exact origin and unpredictable double-submit CSRF. Duplicate cookies and simultaneous bearer/cookie credentials are rejected. Firebase web persistence is memory-only and the transient SDK session is cleared after exchange. Browser reload restores only the server session.

Current logout revokes its session hash. All-device logout and verified contact changes accept fresh proof bound to the current principal, enforce staff MFA for staff accounts, update an immediate database auth-time cutoff, revoke web sessions and Firebase refresh tokens, and audit the action. Status changes invalidate earlier sessions/tokens; reactivation requires fresh sign-in. UID ownership is preserved through phone changes. A conflict requires support reconciliation, never automatic phone-based reassignment.

## Implemented methods

| Family | Methods |
|---|---|
| Identity | POST /onboarding; GET /me; GET /me/memberships |
| Sessions | GET /sessions/csrf; POST /sessions; DELETE /sessions/current; POST /sessions/revoke-all (fresh idToken body) |
| Organizations | GET/POST /staff/organizations; GET /staff/organizations/:id/memberships |
| Invitations | POST /staff/invitations; POST /staff/invitations/accept; POST /staff/invitations/:id/revoke |
| Approval | POST /staff/memberships/:id/status; POST /staff/users/:id/status; POST /staff/vets/:id/credential |
| Recovery/contact | POST /recovery-requests (generic response); POST /me/recovery-requests; GET /staff/recovery-requests; POST /staff/recovery-requests/:id/decision; POST /me/verified-contact |
| Audit | GET /staff/audit (bounded platform-admin projection) |

All paths use /api/v1. DTOs reject unknown fields. Read projections are bounded; administration requires platform membership and recent MFA. These methods supersede the earlier proposed M0 identity list. M4+ methods remain absent. Recovery approval records a reviewed support case; it does not remove a Firebase factor automatically. The operator runbook describes independent identity verification and provider-side factor replacement before restored access.

## Client paths

Web `/identity` handles farmer sign-in/session restore, `/identity/staff` handles staff signup/email verification/MFA enrollment/sign-in/invitation acceptance, `/identity/admin` handles organizations/invitations/status/credential/recovery review, and `/identity/account` handles verified phone changes, revocation and assisted recovery. The verified website defaults to farmer sign-in. Create account asks for a name and calls onboarding after phone verification. Returning users exchange the Firebase credential for a session without posting onboarding. Web and mobile both require current account authorization before presenting records.

Native `/identity`, `/staff-identity` and `/account-security` implement the corresponding Firebase SDK paths. Disabled routes do not eagerly initialize native Firebase modules. Enabled builds require actual Android/iOS identifiers, ignored provider files and HTTPS API via app.config.js, app/auth Expo plugins and static iOS frameworks. Expo Go auth stays disabled. SDK-adapter tests cover restoration after remount and sign-out; those tests do not establish physical-device persistence/storage/app verification.

## Validation scope

The official Firebase Auth emulator and real PostgreSQL exercise actual MFA enrollment/challenge/finalization, first-admin concurrency, invitation consumption, wrong organization/recipient, expiry, stale membership, account suspension, recovery review, immutable audit and immediate token/session invalidation. No real SMS is sent. Browser E2E runs actual Chrome/Playwright against Next, Firebase emulator and the API, including cookie restore, cross-browser isolation, CSRF, staff MFA and administration. Native mocks are explicitly distinguished from hardware tests.

The project owner still needs to supply Firebase project/ADC/native service configuration and run authorized real SMS plus Android/iOS process-kill/deep-link/app-verification/storage tests. This workspace has no adb/Android SDK/Xcode/device. Local Chromium cannot create its required IPC socket, so browser execution is required on the hosted Chrome runner; local failure is not called a pass. No live deployment, real OTP campaign, paid activation or production migration occurred.

References: [Firebase MFA](https://firebase.google.com/docs/auth/web/multi-factor), [session cookies](https://firebase.google.com/docs/auth/admin/manage-cookies), [Auth emulator](https://firebase.google.com/docs/emulator-suite/connect_auth), [native MFA](https://rnfirebase.io/auth/multi-factor-auth), [Expo Firebase](https://docs.expo.dev/guides/using-firebase/), [Expo 58 app configuration](https://docs.expo.dev/versions/v58.0.0/config/app/), [Playwright browsers](https://playwright.dev/docs/browsers).
