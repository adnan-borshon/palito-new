# Palito web and mobile workflow review

**Release decision · Hold**

28 December 2026

The website and native app use authenticated workspaces and a PostgreSQL API. The release still needs provider implementation, approved partner rules and evidence from signed phone builds. The active route checks cover key tasks and error paths. They do not establish that every control works on every device.

## What to check by role

| Person and starting point | Workflow covered locally | Remaining acceptance |
|---|---|---|
| Farmer · Sign-in | Choose login, signup or activation. Enter local or international Bangladesh numbers with Bangla or ASCII digits. Verify the fixed destination, code validation and resend wait. Returning login bypasses signup. | Confirm real OTP delivery, expiry, throttling and account recovery with approved numbers. Verify retention of genuine histories on a sanitized upgrade copy. |
| Farmer and staff · Profile & language | Switch language, edit a farmer display name, preserve a conflicting draft and reload the latest profile. Check that a staff account can only update language. | Test cross-device timing, large text, keyboard focus and translated labels on signed devices. Check each remaining bilingual screen and notification. |
| Farmer · Account security | Check existing identity before a phone change. Detect an unavailable number. Require a fresh proof, revoke existing sessions and remove push registrations. Retry only the unfinished synchronization step. | Test provider interruption, phone loss and device switching on live Firebase. Confirm that a previously signed-in phone loses access. |
| Invited staff · Staff sign-in | Separate email verification, MFA enrollment, MFA challenge, invitation acceptance and session opening. Staff permissions come from active database memberships. | Verify email, SMS and lost-factor recovery on each supported phone. Check expiry and MFA renewal during real shifts. |
| Administrator · Users and access | Select staff by organization. Confirm named membership, recovery and account changes. Reserve an unlinked farmer, request activation and require a different administrator to approve it. Keep codes out of voice readback. | Exercise the approved support procedure and private code delivery with two real administrators. Verify staff device changes and role withdrawal. |
| Farmer · Farm and care | Add and edit farms and animals, open passports, manage calves, upload photos or separate clinical evidence, review vaccinations and book eligible visits. Select an animal for urgent local availability, check empty and changed slots, and distinguish a pending request from an accepted visit. Confirm the selected animal before recording daily adherence. | Check long Bangla names, image permissions, poor connectivity, large herds and the camera and gallery on real phones. Booking currently uses the no-charge pilot setting. |
| Veterinarian · Visits | Publish or withdraw Bangladesh visit times without replacing bookings. Review pending urgent requests first. Check the patient, owner and time before appointment decisions. Record consultations, medicines, prescriptions, vaccination entries and area warnings. Verify clinical history permissions. | Exercise production scheduling, actual clinic coverage, urgent notification delivery, consent changes and camera or microphone denial during consultation. Open availability cannot guarantee emergency response. |
| Farmer and investor · Partnerships | Review district access, proposal, agreement and progress controls under the pilot flag. Payment stays outside Palito. | The current production configuration blocks this pilot. Confirm the approved agreement and access rules before enabling a production workflow. |
| Farmer and bank · Finance | Choose the animal and active bank. Authorize or withdraw an assessment. Require a different reviewer for approval. Review server-calculated terms before applying. | Finance remains sandbox-only. Approve bank rules, contracts, disbursement, collections, reversals and reconciliation. |
| Farmer, insurer and referred vet · Finance | Choose a policy and private evidence, record incident time in Bangladesh, refer to an eligible vet and confirm decisions with separated review and approval. | Approve insurer rules and validate genuine premium, payout, debt allocation, refund and receipt events. |
| Every role · Inbox & support | Open the inbox from the account screen even when other workspaces are disabled. Show only unread notices, open a specific reply and return to the filtered list. Check that a stale reference cannot expose a restricted record. | Verify push taps on locked and unlocked phones. Check switching accounts between receiving and opening an alert. |
| Account holder and platform administrator · Help & support | Open a request in Care, confirm sharing and check that it persists. In Operations, review the pending inbox and respond to the selected request. A reply closes it. Read the response from the originating account. | Confirm staffing, retention and escalation rules. Test concurrent handling by two administrators and verify phone accessibility and reply refresh with signed builds. |
| Administrator · Operations | Review worker health, failed jobs and membership scope. Publish a versioned draft and request an audited summary export. | Rehearse recovery on the target infrastructure. Verify private storage backup, permissions and restoration together with PostgreSQL. |

## Coverage of the original designs

The original [web navigation](../../frontend/web/src/navigation.ts) and [mobile tabs](../../frontend/mobile/src/navigation/index.ts) describe five roles. The [connected navigation](../../frontend/shared/src/workspace-navigation.ts) groups signed-in tasks by workspace. The mapping below tracks functional coverage separately from visual and device testing. The legacy role URLs, fixture account switcher and sample farm must stay out of published builds.

| Original destination | Connected destination | Remaining work |
|---|---|---|
| Farmer home, animals, records and farm setup | Care dashboard, Farms & animals, animal passport | Check long histories, ownership changes, growth and photo layouts. Compare each detail view at large text sizes. |
| Devices, vitals, alerts, scan and AI | Animal sensor and sensor alerts, Veterinary advisory | Check real sensor permissions and incoming readings. Test the signed camera flow and actual advisory provider responses. |
| Care, reminders, visits, emergency, schedule and prescriptions | Care dashboard, Visits, My availability, Prescriptions | Check live response, follow-up and appointment cancellation on both phones. The urgent booking flow only requests an available visit. |
| Vet registry, clinical desk and insurance reviews | Care dashboard and authorized animal records, claim referrals in Finance | Verify consent loss at each detail view and partner-authorized referral decisions. |
| Wallet, bank applications, loans and settlements | Restricted Finance workspace | Implement confirmed activity, dues, receipts, payments and payouts. Verify the partner review queues and reconciliation. |
| Insurer applications, policies and claims | Restricted Finance workspace | Verify policy and claim timelines, incident evidence, partial payments and exceptions under approved rules. |
| Marketplace and orders | Restricted pharmacy and order screens | Connect real stock, payment, dispatch, delivery, cancellation and refund events. |
| Education and administration | Published content, Operations, identity administration | Confirm draft review, audit and export permissions on real staff devices. |
| Profile, notifications, settings and help | Account security, Inbox & support, notification preferences and Operations inbox | Check language coverage and notification access for each staff role. Verify that every enabled contact option reaches an approved destination. |
| Investor partnerships | Care under the partnership setting | Test investor approval, proposal detail, private updates and withdrawal. Money remains outside the app. |

## Interaction and synchronization checks

- The original urgent visit button was below the first viewport on small screens. In the new layout, check that it appears within the first 568 CSS pixels at standard text size when booking is enabled and the farmer has an active animal. Verify that awaiting requests appear above routine records and lose priority when consent ends.
- At 320, 375 and 1366 CSS pixels, check visible control bounds and labels, keyboard submission, changing form modes, selected records and organization changes. The layout script checks a minimum height of 44 CSS pixels for visible controls and clickable checkbox labels in the tested identity and workspace screens. Test the browser with both a real local API and isolated intercepted responses. The production-build layout script uses intercepted responses.
- Enter the inbox as a bank employee with no available finance workspace. Filter to unread, open one private reply and return to the filtered list. Check that the read request follows a successful detail request and contains only the selected ID. Repeat with access withdrawn. On mobile, check app launch and foreground responses, duplicate taps, unrelated destinations and listener cleanup.
- On the identity administration page, load a roster, start an invitation, change the roster from another session and confirm that the draft stays intact. Disconnect and reconnect. Check that switching organizations clears the old draft, and that losing administrative access removes the form. Opening the finance URL without an explicit grant must show an unavailable message without any financial data or actions.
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
