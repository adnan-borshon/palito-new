# Palito

Palito is a Bangla-first livestock care platform for farmers, veterinarians, banks, insurers and administrators. The Next.js web app and Expo mobile app share TypeScript workflows. The NestJS API stores business records in PostgreSQL and uses Firebase for identity.

**Start with verified sign-in.** From your profile, open the dashboard for your approved role. Use **Try the demo** for a device-local preview.

## Try the livestock pilot

After installing dependencies, run `npm run dev:web` and open [Sample farm](http://localhost:3000/pilot-demo). On mobile, open the demo and choose the sample farm. The preview uses fictional records and resets when you leave.

For the connected workflows, follow the local setup below and [enable the livestock pilot](docs/backend/livestock-pilot.md). Select an area in Farm & care to receive local warnings and find partnerships. The pilot ships disabled. Native voice input and phone alerts need a development build.

## Start locally with PostgreSQL

Install Git, Node.js **24.22.3**, npm and Docker with Compose v2. Start Docker Desktop if you use Windows. The commands below also work in PowerShell. Use a local development database.

### 1. Install and prepare the database

```sh
git clone https://github.com/adnan-borshon/palito-new.git
cd palito-new
npm ci --ignore-scripts --no-audit --no-fund
npm run setup:backend
npm run db:up --workspace @palito/backend
npm run db:bootstrap
npm run db:migrate
```

Setup creates `backend/.env` with generated local passwords. Bootstrap creates the database roles. Migrate installs the schema. Keep that file private and keep the generated database URLs when editing it.

### 2. Connect local sign-in

In `backend/.env`, update or add the following settings, keeping one entry per key.

```dotenv
AUTH_MODE=emulator
FIREBASE_PROJECT_ID=demo-palito
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
WEB_ORIGIN=http://localhost:3000
```

For a local walkthrough of all five role dashboards, also add these settings to `backend/.env`. Choose your own local-only webhook secret of at least 16 characters.

```dotenv
HEALTHCARE_NO_CHARGE_PILOT=true
FINANCE_SANDBOX_ENABLED=true
PAYMENT_PROVIDER=sandbox
SANDBOX_WEBHOOK_SECRET=choose-a-local-only-webhook-secret
EXTENSIONS_SANDBOX_ENABLED=true
```

Create `frontend/web/.env.development.local` with these emulator settings. Next.js loads this file during development.

```dotenv
PALITO_API_ORIGIN=http://127.0.0.1:4000
NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-palito
NEXT_PUBLIC_FIREBASE_API_KEY=synthetic-emulator-key
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=demo-palito.firebaseapp.com
NEXT_PUBLIC_AUTH_EMULATOR=true
```

### 3. Start the app

Run each command from the repository root. Keep the terminals open.

| Terminal | Command |
|---|---|
| 1 · Firebase Auth emulator | `npm exec --yes --ignore-scripts --package firebase-tools@15.36.0 -- firebase emulators:start --config backend/firebase.json --project demo-palito --only auth --export-on-exit=backend/.firebase-local` |
| 2 · Palito API | `npm run dev:backend` |
| 3 · Next.js web app | `npm run dev:web` |

Open [database readiness](http://127.0.0.1:4000/api/v1/health/ready). A ready response means the API can query PostgreSQL. After the first graceful emulator shutdown, add `--import=backend/.firebase-local` to terminal 1's command on subsequent starts to keep the same emulator identities. The export contains local sign-in data and is ignored by Git.

### 4. Load sample records and sign in

With PostgreSQL and the Auth emulator running, temporarily add these settings to `backend/.env`. Choose a password of at least 12 characters for local staff sign-in.

```dotenv
SEED_SYNTHETIC=true
LOCAL_SAMPLE_STAFF_PASSWORD=choose-a-local-only-password
```

Run `npm run db:seed:local` from the repository root, then set `SEED_SYNTHETIC=false`. You can run the seed again with the flag enabled. It keeps the same records and does not reset existing emulator passwords or MFA enrollment.

| Role | Local sign-in details |
|---|---|
| Farmer | `+8801700000101`, owns **Shapla Farm** and **Shapla** |
| Second farmer | `+8801700000102`, owns **Doyel Farm** and **Doyel** |
| Veterinarian | `vet@palito.example`, MFA phone `+8801700000111` |
| Bank staff | `bank@palito.example`, MFA phone `+8801700000112` |
| Insurance staff | `insurer@palito.example`, MFA phone `+8801700000113` |
| Administrator | `admin@palito.example`, MFA phone `+8801700000114` |

- **Farmer:** Open [Palito](http://localhost:3000). The app opens verified sign-in. Enter a name and the sample phone number, consent and request a code. Get the code from the Auth emulator terminal, then open **Farm & care**. You can also skip the seed and sign up with a different synthetic phone to start with an empty farm list.
- **Staff:** Open [staff sign-in](http://localhost:3000/identity/staff). Sign in with the sample email and your local staff password. On the first visit, enter the matching MFA phone, choose **Enroll SMS MFA** and verify the code from the emulator terminal. Sign in again, verify the MFA sign-in code and choose **Open staff session**. Sample memberships are already active. The emulator handles both verification flows locally.

### 5. Verify that records persist

As the first sample farmer, open **Farm & care** → **Add farm** and save a uniquely named farm. Refresh, then sign in as the same farmer in a private browser window. The farm should appear in both sessions. The second farmer should see only their own farms. To verify persistence after a restart, stop the API, run `npm run db:down --workspace @palito/backend`, start PostgreSQL again with `db:up`, then restart the API and open the first farmer's dashboard. The named PostgreSQL volume keeps the record.

## Use the same records on web and mobile

The verified dashboard on both clients uses the Palito API as its data source. Point the web app's `PALITO_API_ORIGIN` and the native build's `EXPO_PUBLIC_PALITO_API_ORIGIN` at the same API environment. Both clients must use Firebase apps from the project configured on that API. The native URL must be reachable over HTTPS, and native Firebase sign-in requires a configured Expo development build.

- Farmers can register animals, view their farms and passports, book a vet visit, and open signed prescriptions.
- Verified veterinarians can manage availability, open consented visits, and sign consultations and prescriptions. Staff access requires the existing MFA sign-in.
- Bank staff can review their organization's loan applications, active loans and settlements. Insurer staff can review policy applications, policies and claims. Staff balances and transfers shown in the finance workspace are sandbox records.
- Administrators can review system health, users, educational drafts, audits and reports. The operations workspace requires a verified administrator session.
- Open dashboard lists refresh every 30 seconds and reload when the client returns to the foreground. Use the workspace's **Refresh** action to update immediately. Saved changes go to PostgreSQL. Local demo records stay on their original device.

## Other entry points

| Goal | How to start |
|---|---|
| Explore mobile role designs with local examples | `npm start` starts Expo. `npm run web` opens the Expo browser preview. |
| Explore the web role demo | Run `npm run dev:web`, open `/demo` and follow the labeled demo sign-in. |
| Review bank loans or insurer policies and claims | Sign in as sample staff with MFA, then open **Bank & insurance workspace**. The sample staff accounts start with empty queues until a farmer submits records. |
| Open administration | Sign in as the sample administrator with MFA. **Administration dashboard** opens system health, users, content, audit and reports. Users, content and reports require the extensions sandbox. |
| Use verified native sign-in | Use a configured native development build, platform Firebase files and a reachable HTTPS API. See the [identity guide](docs/backend/identity.md). |
| Process reminders and notifications | With PostgreSQL and the API configured, run `npm run worker --workspace @palito/backend` in another terminal. |

## Troubleshooting

- **I see role switching or the fixed demo code.** Open `http://localhost:3000/identity`. Use `npm run dev:web` for Next.js.
- **Sign-in or API calls fail.** Confirm the emulator and API terminals are running, check database readiness, and restart the API and Next.js after editing env files. Use `localhost:3000` consistently for the web session.
- **The API is alive but readiness returns 503.** Check Docker is running, run `npm run db:up --workspace @palito/backend`, and check bootstrap and migration output. Keep the generated credentials paired with their Docker volume.
- **Stop and resume.** Stop the terminals with Ctrl+C. Run `npm run db:down --workspace @palito/backend` to stop PostgreSQL and retain the development volume. Start it again with the same db:up command. Stop the Auth emulator with Ctrl+C so it saves its export. Use the import option above when restarting it.

## Project checks

From the root, run `npm run lint:all`, `npm run typecheck` and `npm test`. Database integration tests require a disposable PostgreSQL database and the Auth emulator. The browser regression covers role sign-in, database synchronization, a phone-width layout, and a service outage and retry. See the [CI workflow](.github/workflows/ci.yml) for the full setup. The [backend guide index](docs/backend/README.md) covers the API, worker, migrations, security and pilot readiness.
