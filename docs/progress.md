> Current M3 update (2026-11-15): Firebase identity/session paths and opt-in `/identity` client screens are implemented. M3 software now includes staff invitation/approval, MFA/recovery, verified contact changes, revocation and native configuration; live-provider/device acceptance remains separate. Read [identity checkpoint](backend/identity.md) for exact endpoints, setup, actual tests and provider/device release gates and completed staff/recovery implementation. Earlier milestone descriptions below remain historical or proposed unless superseded there.

# Palito mobile & web progress

## Frontend performance verification — 2026-11-29

Next.js loads the demo repository inside demo routes. Care, finance, and identity have independent client bundles. Selected links to those workspaces fetch their destinations on navigation. Website fonts use compressed WOFF2 files and the largest demo images use WebP.

Expo web renders with fallback text while WOFF2 fonts load and downloads demo role modules on demand. Native builds use the embedded Anek Bangla faces when available and evaluate feature modules on first visit. The mobile navigation shell subscribes to session and navigation settings, and demo actions run without fixed response delays on both clients.

| Cold browser load at 390 px | Before | After | Reduction |
|---|---:|---:|---:|
| Next.js `/login` | 581 KB | 441 KB | 24% |
| Next.js `/farmer` | 938 KB | 588 KB | 37% |
| Next.js `/care` | 587 KB | 323 KB | 45% |
| Next.js `/finance` | 701 KB | 401 KB | 43% |
| Expo web `/welcome` | 1,366 KB | 986 KB | 28% |

Measurements sum the encoded resource bodies for JavaScript, fonts, and images in fresh local Edge navigations with caching disabled. The baseline was the existing local working copy on `b68ce13`. The Expo export lists 607 KB fewer native assets per platform. Hermes bytecode measured 3.24 MB for Android and 2.95 MB for iOS.

Web and mobile lint, web/mobile/shared typechecks, and 48 frontend and shared tests passed. The Next.js production build and Expo production exports for web, Android, and iOS passed. Browser checks covered 15 Next.js URLs at 390 px and 1440 px, eight Expo web URLs at 390 px, and onboarding through demo sign-in on both web builds. Production traffic, configured live providers, and physical-device launch times were outside these measurements.

Updated 2026-11-15. **Both `@palito/mobile` (Expo SDK 58) and `@palito/web` (Next.js 16 App Router) are implemented and connected to `@palito/shared`.**

## Backend M2 review checkpoint — 2026-11-15

M0/M1 were reviewed and M2 authorized. The NestJS foundation and core Prisma/PostgreSQL schema/migrations/roles are implemented; [backend progress](backend/progress.md) records actual current checks and limits. All 65 PAL requirements and 53 commands remain mapped. Firebase and domain API workflows are not implemented; stop for user review before M3.

## Current phase

- **Mobile (`frontend/mobile`):** Complete across all five roles (`farmer`, `vet`, `bank`, `insurer`, `admin`) and verified with TypeScript, ESLint, Expo Doctor (`20/20`), shared domain tests (`18/18`), mobile component/journey tests (`11/11`), and static web preview bundle export (`export:web`).
- **Web (`frontend/web`):** Complete across all five roles (`bank`, `vet`, `admin`, `insurer`, `farmer`) using Next.js 16 App Router, React `19.3.0`, TypeScript, Tailwind CSS v4, 3-layer Palito design system tokens (`globals.css`), local `Anek Bangla` + `Plus Jakarta Sans` fonts, split-pane desktop workbenches for institutional/clinical roles, 100% mobile workflow parity for Farmer, and a **Web-to-Mobile Companion Bridge (`MobileHandoffModal`)**.
- **Backend Readiness (`frontend/web/src/lib/client.ts` & `storage.ts`):** All UI components call `useWebApp()` over a decoupled client boundary that automatically injects idempotency `requestId` keys and isolates storage/session handling so a future backend, database, and SMS OTP provider can be attached without modifying React screens.

| Workstream | Status | Evidence / Key Files |
|---|---|---|
| Shared domain repository & persistence | Complete & verified | `frontend/shared/src/*`; 18/18 Node tests pass |
| Mobile application (`@palito/mobile`) | Complete & verified | `frontend/mobile/src/features/registry.tsx`; 11/11 Jest tests pass |
| Web application (`@palito/web`) | Complete & verified | `frontend/web/src/features/registry.tsx`, `bank.tsx`, `vet.tsx`, `admin.tsx`, `insurer.tsx`, `farmer.tsx` |
| Backend-agnostic adapter layer | Complete | `frontend/web/src/lib/client.ts`, `frontend/web/src/lib/storage.ts`, `frontend/web/src/providers/web-provider.tsx` |
| Web-to-Mobile companion bridge | Complete | `AppShell` (`frontend/web/src/components/app-shell.tsx`) + `palito://` deep link & QR modal |

## Token & Context Optimization Index (for future sessions)

To minimize context window usage in future sessions:
1. **Start with `claude-mem`:** Call `work_state_read` and `search(query="Palito")` (`search` → `timeline` → `get_observations`) instead of re-scanning the repository.
2. **Use AST Outlines (`claude-mem`):** Prefer `smart_outline` and `smart_unfold` on feature files (`frontend/mobile/src/features/*` and `frontend/web/src/features/*`) rather than reading full files.
3. **Node 24 Requirement:** Always prepend `$env:Path = "$env:NVM_HOME\v24.22.3;" + $env:Path` in PowerShell before running `npm`, `npx`, or `node`.
