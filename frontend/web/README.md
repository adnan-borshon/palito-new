# `@palito/web` — Palito Responsive Web Application

Next.js 16 (App Router) + React 19 + TypeScript + Tailwind CSS v4 web application for Palito. Connects directly to the NestJS API (`/api/v1/*`) via Next.js rewrites (`PALITO_API_ORIGIN`) using HttpOnly session cookies and CSRF tokens.

## Live Application Routes

| Route | Purpose |
|---|---|
| `/identity`, `/login` | Unified auto-detect farmer sign-in (Bangladesh phone OTP or email OTP), signup, and farmer account activation |
| `/identity/staff` | Staff email/password sign-in, SMS/TOTP MFA enrollment & verification, and staff invitation acceptance |
| `/care` | Farmer & Veterinarian care workspace: farms, herd & calf passports, vaccination schedules, vet bookings, 3-step Urgent Visit modal, prescriptions, video consultations, disease alerts, knowledge hub, and pharmacy |
| `/finance` | Agricultural credit & livestock insurance workspace (bank valuations, 70% LTV loan quotes/repayments, policies, claims, and wallet ledger) when `FINANCE_SANDBOX_ENABLED=true` |
| `/operations` | Platform administrator console: system health, outbox & worker status, support inbox, user access, educational content CMS, audits, and summary reports |
| `/identity/admin` | Organization management, staff invitation/approval, and reserved farmer activation codes |
| `/inbox` | Account-scoped notifications, read/unread filtering, notification preferences, and private support history |
| `/profile` | Signed-in display name & language (`bn`/`en`) editor and account security (phone change, session revocation) |
| `/api/tts` | Server-side Bangla/English TTS audio proxy for on-demand farmer voice playback |

## Voice Typing, Design Tokens & Typography

- **Universal Web Voice Typing:** [`src/features/bangla-voice.tsx`](src/features/bangla-voice.tsx) records audio via `MediaRecorder` (`audio/webm` / `audio/mp4` / `audio/ogg`) across Chrome, Edge, Safari, and Firefox and sends it to `POST /api/v1/ai/transcribe` (with CSRF protection and field-aware hints for farm name, district, address, numbers, urgent symptoms, and AI chat). `Permissions-Policy: microphone=(self)` is enabled in [`next.config.ts`](next.config.ts) across `/care`, `/operations`, `/finance`, `/inbox`, and `/profile`.
- **AI Farm Assistant Drawer:** [`src/features/ai-assistant-drawer.tsx`](src/features/ai-assistant-drawer.tsx) provides Gemini-powered Bangla/English farm triage with animal context, photo upload, voice typing, and voice readback.
- **Color Palette:** Canonical tokens live in [`frontend/shared/src/colors.ts`](../shared/src/colors.ts) and CSS custom properties in [`src/app/globals.css`](src/app/globals.css) (**Deep Riverine Pine-Teal `#1B5E52` + Mineral Stone `#F6F7F6`**).
- **Fonts:** Developer-configurable Bengali & English font presets are controlled in [`frontend/shared/src/typography.ts`](../shared/src/typography.ts) and loaded via `next/font/google` in [`src/lib/fonts.ts`](src/lib/fonts.ts).

## Local Environment (`frontend/web/.env.development.local`)

```dotenv
PALITO_API_ORIGIN=http://127.0.0.1:4000
NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-palito
NEXT_PUBLIC_FIREBASE_API_KEY=synthetic-emulator-key
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=demo-palito.firebaseapp.com
NEXT_PUBLIC_AUTH_EMULATOR=true
```

## Commands

Run from the repository root (or inside `frontend/web`):

```bash
npm run dev:web                       # Start Next.js dev server on http://localhost:3000
npm run build:web                     # Production Next.js build
npm --workspace @palito/web test      # Run web workflow, i18n, typography, and WCAG contrast tests
npm --workspace @palito/web run lint  # ESLint (--max-warnings=0)
npm --workspace @palito/web run typecheck
```
