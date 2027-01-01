# `@palito/backend` — Palito NestJS API & Outbox Worker

NestJS 12 ESM API backed by PostgreSQL 18 (Prisma 7, 27 immutable migrations), Firebase Authentication / server OTP sessions, private file storage (PostgreSQL or S3-compatible), LiveKit video tokens, and Google Gemini AI (`@google/genai`).

For end-to-end local setup with Web and Mobile, start with the [root README](../README.md).

## Security & Boundary Defaults

- **Fail-closed global auth guard:** Every non-`@Public()` route requires either a valid HttpOnly web session cookie (+ `X-CSRF-Token` on mutations) or an authorized mobile Bearer token.
- **Least-privilege PostgreSQL roles:** Setup separates administrator (`DATABASE_ADMIN_URL`), schema-owner migrator (`MIGRATION_DATABASE_URL`), and restricted runtime (`DATABASE_URL` using `palito_runtime`). Never run the API as superuser.
- **Hardened HTTP boundary:** Helmet headers, exact-origin CORS allowlist, strict DTO validation (`whitelist` + `forbidNonWhitelisted`), bounded JSON/raw body limits, per-route rate limits, structured PII-redacting Pino logs, and safe error envelopes with generated `X-Request-Id`.
- **Production lock-down:** `DEPLOYMENT_TIER=production` refuses demo/sandbox/emulator/Swagger flags and requires HTTPS origins, `sslmode=verify-full`, and a verified 27-migration SHA-256 manifest.

## Core API Surface (`/api/v1`)

| Module | Key Routes |
|---|---|
| Health & Sync | `GET /health/live`, `GET /health/ready`, `GET /sync/revisions` |
| Identity & Auth | `GET /sessions/csrf`, `POST /sessions`, `DELETE /sessions/current`, `POST /sessions/revoke-all`, `GET /me`, `PATCH /me/profile`, phone/email OTP routes, staff MFA & invitations, farmer activation codes |
| Farm & Care | Farms, animals & calves, digital passports, vaccinations, vet profiles/slots, regular & urgent appointments, consultations & prescriptions, private files, LiveKit video tokens, area disease alerts |
| Voice & AI | `POST /ai/transcribe` (authenticated Gemini field-aware Bangla/English voice-to-text, max `2 MiB`, `store: false`, never logs/stores audio), `GET /tts` (Bangla/English speech audio proxy), `GET/POST /ai/chat/*` (Gemini Farm Assistant), veterinary advisory |
| Operations & Inbox | `GET /notifications`, notification preferences, adherence tracking, private support requests & admin replies, outbox/worker status, user management, educational content CMS, audits & reports |
| Finance Sandbox | Bank valuations (maker/checker), 70% LTV loan quotes/applications/repayments, insurance policies/claims/referrals, balanced ledger & HMAC webhooks (strictly gated by `FINANCE_SANDBOX_ENABLED=true`) |

## Local Setup & Commands

Use **Node 24.22.3** and **Docker Compose v2**. From the repository root:

```bash
npm ci --ignore-scripts --no-audit --no-fund
npm run setup:backend
npm run db:up --workspace @palito/backend
npm run db:bootstrap
npm run db:migrate
```

From `backend/`:

```bash
npm run dev                     # Build and start API with watch mode on http://127.0.0.1:4000
npm run worker                  # Start background outbox & reminder worker
npm run build                   # Generate Prisma client and compile to dist/
npm run typecheck               # Prisma generate + tsc --noEmit
npm run lint                    # ESLint (--max-warnings=0)
npm test                        # Compile and run unit & HTTP harness tests
npm run test:integration:dev    # Run real PostgreSQL integration tests on a disposable temp DB
npm run preflight:deploy        # Verify 27-migration SHA-256 manifest and tier configuration
npm run openapi                 # Export generated OpenAPI spec to openapi.json
```

> **Note:** Never edit an already-applied file in `backend/prisma/migrations/` and never use `prisma db push`. Add reviewed migrations and update the preflight manifest when schema changes are authorized.

See [`docs/backend/README.md`](../docs/backend/README.md) for the full backend documentation index (architecture, database design, security matrix, runbooks, and pilot readiness).
