# Livestock pilot

Use the repository’s local Node 24.22.3, PostgreSQL and Firebase emulator setup. Run the migration preflight and deploy only to a disposable development database. The 14-file manifest retains every M10 entry. Start the API and outbox worker with matching flags. All new switches default to false.

| Switch | Capability | Check |
|---|---|---|
| CALVES_ENABLED | Register calves and maintain growth history in Farm & care | Compare mother and child passports. Edit weight, mark adult and verify the tag is unchanged. |
| VACCINES_ENABLED | Owner reports, signed vaccination-only visits, schedules and boosters | Test a scheduled visit and then a dose. Only a signed administered dose contributes to vaccination counts. |
| AREA_ALERTS_ENABLED | District and upazila subscriptions and warnings | Choose an area on each account. Compare a local warning with a district warning and close it. |
| PARTNERSHIPS_ENABLED | Local investment pilot with offline payments | Apply for review, approve from a separate admin account, publish a proposal and accept one local investor. Forbidden in production. |
| BANGLA_VOICE_ENABLED | Listen, repeat, adjust rate, dictate drafts and navigate | Test a phone with and without a Bengali voice and verify manual input remains available. |
| PUSH_PILOT_ENABLED | Optional Expo delivery alongside inbox notices | Requires separately approved non-production credentials, an Expo project and development builds. Disabled for these checks. |

## Local exercise

Follow the [local setup](../../README.md) with synthetic identities. Add these development flags in backend/.env, keeping one entry for each setting. Leave provider secrets unset.

```dotenv
CALVES_ENABLED=true
VACCINES_ENABLED=true
AREA_ALERTS_ENABLED=true
PARTNERSHIPS_ENABLED=true
BANGLA_VOICE_ENABLED=true
PUSH_PILOT_ENABLED=false
WORKER_ENABLED=true
```

Run `npm run worker --workspace @palito/backend` in its own terminal. A phone requires the configured HTTPS API and native Firebase build. Do not point a phone at production for a test. For automated desktop checks run `npm run build:web` followed by `node backend/scripts/verify-pilot-browser.mjs`. This starts a temporary localhost server on port 3198, intercepts API calls with test fixtures and replaces speech synthesis with a recorder. It checks that former sample routes return 404 and verifies connected dashboards at 375 and 1366 pixels.

## User journeys

- Use /care after verified sign-in. For local tests, use the Firebase Auth emulator and a disposable PostgreSQL database. Choose **Set area** before alerts or matching. A text address is never converted to a guessed location. The area list uses the [Bangladesh National Portal](https://bangladesh.gov.bd/views/upazila-list) snapshot from December 22, 2026. Review changes and map renamed codes before replacing the directory.
- Registration uses cattle or buffalo, optional same-farm maternal linkage, current measured weight and optional birth weight. Attach a photograph from the passport. Existing animals keep their records. A recorded calf remains a calf until the owner confirms adulthood.
- A vet uses **Vaccination visit** during an authorized appointment. The 09:00 Bangladesh reminder is the selected date at 03:00 UTC. A later entry with the same vaccine name supersedes the previous reminder. Historic reports remain owner observations. No automatic dose or age policy is inferred.
- An active, verified clinic vet records a private finding and confirms a broadcast. Recipients only see standardized disease category, area, species, status, severity, issue time and contact guidance. A vet can close or revise their own warnings. Each revision has a separate audit record. No animal identifiers, farmer names or precise addresses are published. Location is self-selected. Validate geographical authority and incident review procedures with the pilot operator before public rollout.
- **Partnerships** is a separate investor permission on the same verified account. Open projects are visible to approved investors in the selected district. Use only material intended for this audience in the title, terms and selected animal photograph. Farm projects can omit animal links. Whole herds use multiple individually reserved animals. Amounts are entered in BDT and sent in poisha. The farmer confirms a single interested investor, both can post updates, and the farmer posts a final outcome to release the reservation. There is no platform payment, automatic ownership change, yield calculation or guarantee.
- Voice commands include “আমার গরুগুলো দেখাও”, “নতুন বাছুর যোগ করো”, “কোন গরুর টিকা বাকি আছে”, “আমার এলাকায় কোনো রোগ হয়েছে” and “আমার নতুন বিজ্ঞপ্তিগুলো পড়ে শোনাও”. Review dictated fields manually. Voice never submits a form. Use an unlocked, private device for readback. System voices and microphone support vary. The short bundled prompts were synthesized offline with eSpeak NG’s Bengali voice and require native-speaker review.

## Service contracts

The routes below use the existing authenticated /api/v1 transport. Send an Idempotency-Key for writes. Keep existing CSRF, MFA and session checks. Obtain the feature switches from GET /me. The API independently checks each operation.

| Area | Routes and restrictions |
|---|---|
| Calves | Use POST /animals with calfOrigin, optional motherId and birth weight. Owner edits use the existing versioned animal route. The passport includes measurements and maternal details. |
| Vaccination | POST /animals/:id/vaccinations/reports creates an unverified history entry. POST /consultations/:id/vaccinations requires the assigned vet and If-Match. GET /vaccination-schedule lists the next 100 enabled reminders for active animals owned by the caller. |
| Geography | GET /local-areas and POST /me/area use the directory code and selection version. GET and POST /area-warnings and PATCH /area-warnings/:id cover area visibility, issuance and author-only revisions. Use If-Match for revisions. |
| Projects | POST /investors and POST /investors/:id/review cover application and independent review. GET and POST /partnerships, GET /partnerships/:id/photo and POST /partnerships/:id/actions enforce participant visibility, district eligibility and project state. The list returns at most 100 projects. |
| Inbox | GET /notifications supports newestFirst=true and unreadOnly=true with cursor paging. Defaults preserve the earlier ordering. Readback does not mark a notice read. POST /me/push-device registers or removes a token. POST /me/push-device/revoke accepts the account-scoped registration handle for sign-out. |

## Operations and rollback

Leave EXPO_ACCESS_TOKEN unset until a controlled test is approved. Set EXPO_PUBLIC_PUSH_PILOT=true on the approved development build to handle inbox taps. Remote push requires push permission, user preference and device registration. Accepted tickets are provider acknowledgements only. The phone stores only a registration handle for sign-out. The API scopes revocation to the signed-in user. If the network is unavailable, sign-out still proceeds and generic cues can continue. Disable phone notifications before sharing a device. Only the five most recently registered devices per account are selected. Registrations stop receiving deliveries 30 days after registration unless renewed. A lost response from a provider can cause a duplicate phone notification. Inbox rows remain deduplicated. Test locked, silent and offline devices and disabled microphone and notification permissions. Confirm no sensitive details leave the authenticated screen.

Disable an affected flag on the API and worker, restart and verify access is closed. Keep migration history and all previously committed evidence. Existing project reservations intentionally continue to prevent conflicting loans. Close or cancel commitments before planned disablement. Review outbox retries, dead letters, duplicate warnings, membership revocations and access failures. Stop the pilot on unauthorized disclosure. Do not deploy, enable paid services or transfer funds from this guide.
