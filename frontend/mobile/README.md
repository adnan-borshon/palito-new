# `@palito/mobile` — Palito Expo React Native Mobile App

Expo Router + React Native mobile application for Android and iOS, sharing domain logic (`CareWorkspace`, `FinanceWorkspace`), i18n, color tokens, and font presets with `@palito/shared` and `@palito/web`.

## Key Features & Expo Go Support

- **Unified Auto-Detect Sign-In ([`screen-enabled.native.tsx`](src/features/identity/screen-enabled.native.tsx)):** Single `"Mobile number or Email"` input supporting Bangladesh Phone OTP (`+880` / Bangla digits), Email OTP, Farmer Account Activation, and Staff Email + Password + 2-Step Verification (MFA). Session tokens are stored securely via `expo-secure-store`.
- **Role Workspaces (`src/app/`):**
  - `/care` — Farms, herd & calf passports, vaccination schedule, vet visits, 3-step Urgent Visit modal, prescriptions, video consultations, disease alerts, knowledge hub, and pharmacy.
  - `/finance` — Bank valuations, 70% LTV loan quotes/repayments, insurance policies & claims, and wallet ledger (when enabled on the API).
  - `/operations` — Administrator console (system health, support inbox, organizations, users, educational content, audits, reports).
  - `/inbox` — Notifications, read/unread filters, preferences, and private support requests.
  - `/profile` — Display name, `bn`/`en` language switcher, and account security.
- **Universal Voice Typing & Playback (Works in Expo Go AND Native Builds):**
  - **Voice Typing ([`voice.native.tsx`](src/features/care/voice.native.tsx)):** Records compressed `.m4a` audio via `expo-audio` (`useAudioRecorder`) and uploads to `POST /api/v1/ai/transcribe` for field-aware Bangla & English Gemini transcription across all forms, Urgent Visit symptoms, and the AI Farm Assistant modal — **no custom dev build required for voice typing**.
  - **Voice Playback ([`voice-speak.native.tsx`](src/features/care/voice-speak.native.tsx)):** 3-tier playback via `expo-audio` (`playsInSilentMode: true`) streaming `/api/v1/tts` with automatic offline `expo-speech` fallback.
- **Design System & Typography:** Uses [`PALITO_COLORS`](../shared/src/colors.ts) via [`src/theme/index.ts`](src/theme/index.ts) (**Deep Riverine Pine-Teal `#1B5E52` + Mineral Stone `#F6F7F6`**) and developer-configurable Bengali/English font presets via [`src/theme/use-app-fonts.ts`](src/theme/use-app-fonts.ts).

## Local Environment (`frontend/mobile/.env.local`)

```dotenv
EXPO_PUBLIC_MOBILE_AUTH_ENABLED=true
# Use your computer's LAN IP (e.g. http://192.168.1.10:4000) when testing on a physical phone in Expo Go,
# or http://127.0.0.1:4000 on an Android emulator (auto-mapped to 10.0.2.2 in dev mode).
EXPO_PUBLIC_PALITO_API_ORIGIN=http://127.0.0.1:4000
EXPO_PUBLIC_FIREBASE_PROJECT_ID=demo-palito
EXPO_PUBLIC_FIREBASE_API_KEY=synthetic-emulator-key
EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
```

## Commands

Run inside `frontend/mobile` (or via `--workspace @palito/mobile`):

```bash
npx expo start                                    # Start Metro dev server (scan QR in Expo Go)
npx expo lint                                     # Expo ESLint
npx tsc --noEmit                                  # TypeScript typecheck
npm test                                          # Run Jest unit & component tests
npx expo export --platform android                # Verify Android production JS bundle
```
