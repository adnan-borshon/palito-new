# Palito web and mobile workflow review

**Release decision · Hold**

28 December 2026

The website and native app use authenticated workspaces and a PostgreSQL API. The release still needs provider implementation, approved partner rules and evidence from signed phone builds. The active route checks cover key tasks and error paths. They do not establish that every control works on every device.

## What to check by role

| Person and starting point | Workflow covered locally | Remaining acceptance |
|---|---|---|
| Farmer · Sign-in | Choose login, signup or activation. Enter local or international Bangladesh numbers with Bangla or ASCII digits. Verify the fixed destination, code validation and resend wait. Returning login bypasses signup. | Confirm real OTP delivery, expiry, throttling and account recovery with approved numbers. Verify retention of genuine histories on a sanitized upgrade copy. |
| Farmer · Account security | Check existing identity before a phone change. Detect an unavailable number. Require a fresh proof, revoke existing sessions and remove push registrations. Retry only the unfinished synchronization step. | Test provider interruption, phone loss and device switching on live Firebase. Confirm that a previously signed-in phone loses access. |
| Invited staff · Staff sign-in | Separate email verification, MFA enrollment, MFA challenge, invitation acceptance and session opening. Staff permissions come from active database memberships. | Verify email, SMS and lost-factor recovery on each supported phone. Check expiry and MFA renewal during real shifts. |
| Administrator · Users and access | Select staff by organization. Confirm named membership, recovery and account changes. Reserve an unlinked farmer, request activation and require a different administrator to approve it. Keep codes out of voice readback. | Exercise the approved support procedure and private code delivery with two real administrators. Verify staff device changes and role withdrawal. |
| Farmer · Farm and care | Add and edit farms and animals, open passports, manage calves, upload photos or separate clinical evidence, review vaccinations and book eligible visits. Confirm the selected animal before recording daily adherence. | Check long Bangla names, image permissions, poor connectivity, large herds and the camera and gallery on real phones. Booking currently uses the no-charge pilot setting. |
| Veterinarian · Visits | Check the patient, owner and time before appointment decisions. Record consultations, medicines, prescriptions, vaccination entries and area warnings. Verify clinical history permissions. | Exercise production scheduling, voice input, notification delivery, consent changes and camera or microphone denial during consultation. |
| Farmer and investor · Partnerships | Review district access, proposal, agreement and progress controls under the pilot flag. Payment stays outside Palito. | The current production configuration blocks this pilot. Confirm the approved agreement and access rules before enabling a production workflow. |
| Farmer and bank · Finance | Choose the animal and active bank. Authorize or withdraw an assessment. Require a different reviewer for approval. Review server-calculated terms before applying. | Finance remains sandbox-only. Approve bank rules, contracts, disbursement, collections, reversals and reconciliation. |
| Farmer, insurer and referred vet · Finance | Choose a policy and private evidence, record incident time in Bangladesh, refer to an eligible vet and confirm decisions with separated review and approval. | Approve insurer rules and validate genuine premium, payout, debt allocation, refund and receipt events. |
| Administrator · Operations | Review worker health, failed jobs and membership scope. Publish a versioned draft and request an audited summary export. | Rehearse recovery on the target infrastructure. Verify private storage backup, permissions and restoration together with PostgreSQL. |

## Interaction and synchronization checks

- At 320, 375 and 1366 CSS pixels, check visible control bounds and labels, identity touch targets, keyboard submission, changing form modes, selected records and organization changes. Test the browser with both a real local API and isolated intercepted responses. The production-build layout script uses intercepted responses.
- Check that the form opened for one record cannot save a different record. Close the first form, open the second, then submit. Confirm the resource ID, submitted fields and version at the server.
- Foreground workspaces poll every three seconds. An interrupted probe pauses editing. On the web, the offline event also pauses editing. An open form retains its current values in memory while the same screen stays open. Restoring the connection never submits that form. Changes of account or access clear the previous workspace.
- Verify real web-to-phone and phone-to-web latency, simultaneous changes and reconnection using the same account on separate devices. Include backgrounding, app termination, screen rotation, large text, assistive technology and slow or denied media permissions. Browser widths and component tests cannot validate these behaviors on physical devices.

## Release dependencies

1. Obtain the approved collection gateway for bKash and Nagad and the separate partner payout contracts. Implement authenticated confirmations, duplicate handling, refunds, reconciliation and exception review. The farmer wallet must show confirmed activity, receipts and dues. Funds remain with the provider.
2. Replace the sandbox commerce and fulfillment path with authorized operator events. Confirm product availability, prescription checks, cancellation and refund behavior. Keep all sandbox flags disabled in production.
3. Complete provider tests for Firebase, transactional SMS, Expo push and receipts, OpenAI, LiveKit and private storage. Exercise a compatible sensor through pairing, telemetry, disconnect and alert acknowledgement.
4. Compare the remaining historical role designs against the connected screens, including edge cases, navigation and detailed records. Test signed Android and iOS builds and the website. Resolve accessibility and workflow failures before release.
5. Rehearse the migration with known account owners, exclude sample records, restore backups and reconcile external effects. The [release data check](runbook.md#check-an-upgraded-database-before-opening-access) catches known seeds and simulator records. Verify the provenance and ownership of every retained account separately. Record release evidence against the exact reviewed build. Cloud deployment is separate.

## Reproducing local checks

Use the repository Node version and the [backend setup](../../backend/README.md). Keep tests on disposable data. The [CI workflow](../../.github/workflows/ci.yml) shows the environment for PostgreSQL, Firebase Auth emulator and browser integration. The [runbook](runbook.md) covers service-specific prerequisites.

| Check | Command from the project root |
|---|---|
| Static validation | `npm run typecheck` and `npm run lint:all` |
| Workspace tests, including isolated legacy tests | `npm test` |
| API build | `npm run build:backend` |
| Database and optional browser scenarios | `npm run test:backend:integration` with local test database and emulator configuration |
| Web build and layout | `npm run build:web` then `node backend/scripts/verify-pilot-browser.mjs` |
| Browser bundle checks | `npm run export:web` then `node backend/scripts/verify-client-builds.mjs` |
| Android and iOS JavaScript bundle checks | Use the CI native export from `frontend/mobile`, then `node backend/scripts/verify-client-builds.mjs --native` from the root |

See [current results](progress.md) for actual runs, retries and skipped checks. Historical demo modules remain available as isolated tests and design references. The bundle scan checks selected retired symbols and entry points. It does not certify provider readiness or establish full UI coverage.
