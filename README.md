# Palito

**Palito** is a Bangla-first (`bn` / `en`) livestock healthcare, digital health passport, and agricultural finance platform for **farmers, veterinarians, bank staff, insurers, and platform administrators** in Bangladesh.

The Next.js web application and Expo React Native mobile app share TypeScript domain logic, color tokens, and typography presets, backed by a NestJS REST API, PostgreSQL (Prisma), Firebase Authentication, and Google Gemini AI.

---

## Key Capabilities

- **Unified Sign-In & Role-Scoped Workspaces:** Single auto-detect sign-in on both Web and Mobile supporting Bangladesh phone OTP (`+880` / Bangla digits), email OTP, farmer account activation, and staff email/password + 2-step verification (MFA).
- **Farm & Herd Care (`/care`):** Farm and herd registration, calf passports with growth history, vaccination schedules and verified vet-signed vaccine records, appointment booking, 3-step **Urgent Veterinary Visit** wizard, signed digital prescriptions, LiveKit video consultations, private clinical evidence uploads, and area disease alerts.
- **Palito AI Farm Assistant:** Role-scoped Bangla/English veterinary triage and farm guidance powered by Google Gemini (`@google/genai`), supporting animal context and photo attachments with clinical urgency classification.
- **Universal Bangla & English Voice Typing + Playback:**
  - **Voice Typing (`POST /api/v1/ai/transcribe`):** Works across **Expo Go**, native Android/iOS builds, and all modern browsers (Chrome, Edge, Safari, Firefox) via `expo-audio` / `MediaRecorder` + Gemini field-aware transcription (recognizes all 64 Bangladesh districts, livestock breeds/symptoms, and spoken Bangla numbers/fractions like `দেড় একর` → `1.5`, `পঞ্চাশ হাজার টাকা` → `50000`).
  - **Voice Readback (`GET /api/v1/tts`):** On-demand Bangla and English card/page narration using server-streamed audio with offline device fallback.
- **Agricultural Finance Sandbox (`/finance`):** Independent bank livestock valuations (maker/checker), 70% LTV collateralized loan quotes and repayment schedules, livestock insurance enrollment, vet claim referrals, and balanced append-only ledger accounting (explicitly gated by `FINANCE_SANDBOX_ENABLED=true`, forbidden in production).
- **Inbox, Support & Operations (`/inbox`, `/operations`, `/identity/admin`, `/profile`):** Account-scoped notifications, private support tickets with admin replies, organization/staff/farmer-activation management, educational content publishing, outbox worker monitoring, and audit/report exports.

---

## Repository Structure

| Workspace / Path | Technology | Responsibility |
|---|---|---|
| [`backend/`](backend/) | NestJS 12, Prisma 7, PostgreSQL 18, `@google/genai` | Authenticated `/api/v1` REST API, outbox worker, 27 PostgreSQL migrations, deployment preflight |
| [`frontend/shared/`](frontend/shared/) | Portable TypeScript (`@palito/shared`) | Shared workspace controllers (`CareWorkspace`, `FinanceWorkspace`), i18n, voice helpers, canonical colors (`colors.ts`), developer font presets (`typography.ts`) |
| [`frontend/web/`](frontend/web/) | Next.js 16 (App Router), React 19, Tailwind CSS v4 | Responsive desktop & mobile-web client for all 5 stakeholder roles |
| [`frontend/mobile/`](frontend/mobile/) | Expo SDK / React Native, Expo Router, `expo-audio` | Native Android & iOS mobile app (runs directly in **Expo Go** or native dev builds) |
| [`scripts/`](scripts/) | PowerShell & Node utilities | One-command local launcher ([`start-palito.ps1`](scripts/start-palito.ps1)) |
| [`docs/`](docs/) | Markdown documentation | Backend architecture, security, runbooks, design system, and milestone checkpoints |

---

## Design System & Developer Customization

- **Color Palette (`Deep Riverine Pine-Teal + Mineral Stone`):** Defined centrally in [`frontend/shared/src/colors.ts`](frontend/shared/src/colors.ts) and mirrored in [`frontend/web/src/app/globals.css`](frontend/web/src/app/globals.css) and [`frontend/mobile/src/theme/index.ts`](frontend/mobile/src/theme/index.ts). Every foreground/background pair meets WCAG 2.1 AA (4.5:1+), with primary actions (`#1B5E52` on `#FFFFFF`, 7.58:1) and body ink (`#17211F`, 16.49:1) meeting AAA. See [`docs/design-system.md`](docs/design-system.md).
- **Developer-Only Font Switching:** Edit `ACTIVE_BENGALI_FONT` (9 presets including `anek-bangla`, `noto-serif-bengali`, `hind-siliguri`, `tiro-bangla`, `shadhinota`) and `ACTIVE_ENGLISH_FONT` (9 presets including `plus-jakarta-sans`, `times-new-roman`, `inter`, `lora`, `merriweather`) in [`frontend/shared/src/typography.ts`](frontend/shared/src/typography.ts). See [`frontend/shared/assets/fonts/README.md`](frontend/shared/assets/fonts/README.md) for dropping optional custom `.woff2`/`.ttf` files.

---

## Quick Start (Local Development)

### Prerequisites

Install **Git**, **Node.js 24.22.3**, **npm**, and **Docker** (with Compose v2; start Docker Desktop on Windows).

### 1. Install dependencies & prepare PostgreSQL

```sh
git clone https://github.com/adnan-borshon/palito-new.git
cd palito-new
npm ci --ignore-scripts --no-audit --no-fund
npm run setup:backend
npm run db:up --workspace @palito/backend
npm run db:bootstrap
npm run db:migrate
```

`setup:backend` generates `backend/.env` with random local passwords (kept private and git-ignored). `db:bootstrap` creates the restricted `palito_migrator` and `palito_runtime` roles, and `db:migrate` applies all 27 PostgreSQL migrations.

### 2. Configure local environment

In `backend/.env`, set local authentication and feature flags as needed:

```dotenv
AUTH_MODE=emulator
FIREBASE_PROJECT_ID=demo-palito
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
WEB_ORIGIN=http://localhost:3000

# Optional local feature flags
CALVES_ENABLED=true
VACCINES_ENABLED=true
AREA_ALERTS_ENABLED=true
BANGLA_VOICE_ENABLED=true
HEALTHCARE_NO_CHARGE_PILOT=true
FINANCE_SANDBOX_ENABLED=true
PAYMENT_PROVIDER=sandbox
SANDBOX_WEBHOOK_SECRET=choose-a-local-only-webhook-secret
EXTENSIONS_SANDBOX_ENABLED=true
AI_CHAT_ENABLED=true

# Optional: enables live Gemini AI Farm Assistant + Voice Typing
AI_ADVISORY_PROVIDER=gemini
GEMINI_API_KEY=your-gemini-api-key
GEMINI_MODEL=gemini-3.5-flash-lite
```

Create `frontend/web/.env.development.local`:

```dotenv
PALITO_API_ORIGIN=http://127.0.0.1:4000
NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-palito
NEXT_PUBLIC_FIREBASE_API_KEY=synthetic-emulator-key
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=demo-palito.firebaseapp.com
NEXT_PUBLIC_AUTH_EMULATOR=true
```

For Expo mobile development, create `frontend/mobile/.env.local` pointing `EXPO_PUBLIC_PALITO_API_ORIGIN` at your machine's LAN IP (for a physical phone in Expo Go) or `http://127.0.0.1:4000` (auto-mapped to `10.0.2.2` on Android emulator). See [`frontend/mobile/README.md`](frontend/mobile/README.md).

### 3. Start the stack

**Option A — One-command launcher (Windows PowerShell):**

```powershell
.\scripts\start-palito.ps1            # Starts PostgreSQL, Firebase Emulator, API (auto-rebuilds if stale), Worker, Web, and Expo Metro
.\scripts\start-palito.ps1 -NoMobile  # Web + Backend only
```

**Option B — Manual terminals (cross-platform):**

| Terminal | Command |
|---|---|
| 1 · Firebase Auth Emulator | `npm exec --yes --ignore-scripts --package firebase-tools@15.36.0 -- firebase emulators:start --config backend/firebase.json --project demo-palito --only auth --export-on-exit=backend/.firebase-local` |
| 2 · Palito API | `npm run dev:backend` |
| 3 · Outbox Worker (optional) | `npm run worker --workspace @palito/backend` |
| 4 · Next.js Web App | `npm run dev:web` |
| 5 · Expo Mobile App (optional) | `cd frontend/mobile && npx expo start` |

Verify backend readiness at `http://127.0.0.1:4000/api/v1/health/ready`.

### 4. Seed local sample accounts (optional)

With PostgreSQL and the Auth emulator running, temporarily add to `backend/.env`:

```dotenv
SEED_SYNTHETIC=true
LOCAL_SAMPLE_STAFF_PASSWORD=choose-a-local-only-password
```

Run `npm run db:seed:local`, then set `SEED_SYNTHETIC=false`.

| Role | Local sign-in | Workspace |
|---|---|---|
| Farmer 1 | `+8801700000101` (owns **Shapla Farm** & **Shapla**) | `/care`, `/finance`, `/inbox` |
| Farmer 2 | `+8801700000102` (owns **Doyel Farm** & **Doyel**) | `/care`, `/finance`, `/inbox` |
| Veterinarian | `vet@palito.example`, MFA phone `+8801700000111` | `/care`, `/finance`, `/inbox` |
| Bank Staff | `bank@palito.example`, MFA phone `+8801700000112` | `/finance`, `/inbox` |
| Insurer Staff | `insurer@palito.example`, MFA phone `+8801700000113` | `/finance`, `/inbox` |
| Administrator | `admin@palito.example`, MFA phone `+8801700000114` | `/operations`, `/identity/admin`, `/inbox` |

---

## Verification & Checks

Run from the repository root:

```sh
npm run typecheck    # TypeScript checks across shared, web, mobile, and backend
npm run lint:all     # ESLint (max-warnings=0) + expo lint across all workspaces
npm test             # Unit & HTTP harness tests across shared, web, mobile, and backend
npm run build:backend
npm run build:web
```

- **PostgreSQL integration tests:** `cd backend && npm run test:integration:dev` (uses a disposable temporary database; never touches your development data).
- **Deployment preflight:** `npm run preflight:deploy --workspace @palito/backend` verifies the immutable 27-migration SHA-256 manifest and tier configuration.

---

## Further Documentation

| Guide | What it covers |
|---|---|
| [`backend/README.md`](backend/README.md) | NestJS API architecture, routes, database roles, and test commands |
| [`frontend/web/README.md`](frontend/web/README.md) | Next.js 16 routes, voice typing/TTS, CSRF/cookie auth, and commands |
| [`frontend/mobile/README.md`](frontend/mobile/README.md) | Expo Router screens, Expo Go voice recording/playback, secure storage, and Jest tests |
| [`docs/design-system.md`](docs/design-system.md) | Deep Riverine Pine-Teal palette, WCAG contrast ratios, typography, and layout rules |
| [`docs/backend/README.md`](docs/backend/README.md) | Index of backend architecture, API contracts, security, pilot guides, and runbooks |
| [`docs/backend/livestock-pilot.md`](docs/backend/livestock-pilot.md) | Feature flags (calves, vaccines, area alerts, voice, push) and verification |
