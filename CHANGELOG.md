# Changelog

## 2026-12-14 - Security Boundaries, Initial Bundle Splitting & Reliability Hardening

### Added

- Added P0 database security hardening migration `supabase/migrations/20261214000000_harden_security_boundaries.sql`:
  - Dropped unauthenticated `public.replace_user_module_template_characters` and hardened `app_private.upsert_user_module_template_characters` with owner/`service_role` checks, anti `-1-1-1` key-drift stabilization, and revoked direct client `EXECUTE` privileges.
  - Added `SECURITY INVOKER` `BEFORE INSERT OR UPDATE` trigger on `public.profiles` protecting `is_vip`, `level`, `experience`, `user_code`, and `created_at` from direct client mutation while preserving `SECURITY DEFINER` RPCs (`claim_experience`, `handle_new_user`) and `service_role`.
  - Removed direct client `INSERT`/`UPDATE`/`DELETE` policies & grants on `public.daily_activities`.
  - Tightened `public.characters` `INSERT`/`UPDATE` RLS policies and update boundary trigger (`room_id` membership check, non-archived/completed check, ownership transfer block).
  - Updated `public.get_room_clue_wall` to authorize via `rooms.kp_id` / active `public.room_members` instead of `characters.room_id`.
  - Redacted KP-sensitive NPC/monster fields (`notes`, `backstory`, `spells`, `items`, `skills`, `stats`, `inventory`) for non-keeper callers in `app_private.get_room_session_snapshot`.
- Added lazy-loaded voice shells `components/voice/VoiceRoomShell.tsx` and `components/voice/SidebarVoiceSection.tsx` so LiveKit JS & CSS only load in voice rooms.
- Added `utils/lazyWithRetry.ts` for one-shot `ChunkLoadError` auto-reload recovery and version-update refresh guidance in `components/ErrorBoundary.tsx`.
- Added `supabase/.env.example` for backend secret isolation and `supabase/manual_scripts/README.md` + `RAISE EXCEPTION` safety guards on legacy destructive SQL scripts.

### Changed

- Eliminated >1.4 MB of initial page load JS/CSS preloads by removing top-level `@livekit/components-styles` from `App.tsx`, moving `commonjsHelpers` into `vendor-react`, splitting `vendor-konva` and `vendor-yjs`, and lazy-loading non-initial tabs/dialogs in `Home.tsx` and `UserModuleUploadDialog.tsx`.
- Hardened Edge Functions (`livekit-token`, `ask-ai`, `music-proxy`) and `server/livekitToken.ts`: `room_members`-based voice auth + 2h TTL, strict CORS without legacy domain or blind empty `Origin`, AI payload limits (`<=20` messages / `<=12,000` chars) + `deepseek-chat` default + `AI_API_URL` gateway support + per-user rate limit + 30s timeout + accurate HTTP status forwarding, and authenticated `music-proxy` with 10s timeout, 200-track cap, 2 MB body cap, and removal of third-party public proxies in `services/musicCatalog.ts`.
- Fixed clue wall retraction bug by passing `isKP` to `useRoomToolsState(roomId, isKP)`: non-keeper players treat server-redacted `get_room_clue_wall` results as authoritative, never write back to `clue_walls`, and do not subscribe to Keeper-only `clue_walls` `postgres_changes`.
- Scoped `useGlobalPresence` state sync to lobby views (`syncEnabled: !currentRoomId`) while keeping the user's presence tracked so in-room Keepers remain visible in the lobby without causing top-level in-room re-renders.
- Hardened CI/CD & scripts: pinned `DEPLOY_KNOWN_HOSTS` and `--delay-updates --delete-after --exclude='.well-known/'` in `.github/workflows/deploy.yml`, restricted `.github/workflows/ci.yml` to `pull_request` with build env placeholders, enforced `typecheck` + `vitest` + `build` and explicit staging in `scripts/publish_main.ps1`, expanded `tailwind.config.js` content globs, restored pinch-zoom accessibility in `index.html`, and moved `livekit-server-sdk` to `devDependencies`.

### Verification

- `npm run typecheck` passed.
- `npx vitest run` passed: 64 files, 285 tests.
- `npm run build` passed; verified `dist/index.html` no longer preloads `vendor-livekit`, `vendor-markdown`, `vendor-konva`, or `vendor-yjs`.

## 2026-06-07 - Room Experience Tools

### Added

- Added a new in-room `Room Tools` entry from the sidebar.
- Added a room report view with separate public and Keeper-only sections.
- Added a clue wall for Keepers to create, hide, reveal, tag, delete, and link clues to recent public room logs.
- Added invitation and scheduling foundations in the room tools view.
- Added character snapshot capture for end-of-session continuity.
- Added a Keeper toolbox for NPC/monster speaking identities and batch secret rolls.
- Added CoC automation commands through the existing chat command path:
  - `.growth <skill> <currentValue> <roll>`
  - `.bp bonus <tens...> <ones>`
  - `.penalty penalty <tens...> <ones>`
  - `.opp <name> <target> <roll> <name> <target> <roll>`
- Added membership-backed room authority helpers for join and restore flows.
- Added user-facing join failure and kicked-state feedback helpers.
- Added service-level behavior models for clue visibility, invitations, Keeper toolbox actions, session snapshots, voice feedback, room members, and room authority.
- Added agent docs and the room experience PRD under `docs/`.

### Changed

- Removed the duplicate sidebar room member panel from the room UI. Participant/voice indicators remain on the existing role and character lists.
- Updated story report generation so public reports exclude private messages and secret dice.
- Extended room session state to expose room role, membership status, room member items, and membership-aware kick behavior.
- Extended the existing tabletop command parser and command handler instead of adding a separate dice system.
- Ignored local Codex preview artifacts with `.codex-run/`.

### Verification

- `npm test` passed: 18 files, 51 tests.
- `npm run typecheck` passed.
- `npm run build` passed.

### Known Limitations

- Room tools data is currently persisted in browser `localStorage` per room. It is useful for local continuity, but it is not yet synced through Supabase or realtime channels.
- Invitation and scheduling are functional in the room UI, but do not yet send external notifications, calendar events, or mobile push reminders.
- Character snapshots are captured in the room tools UI, but are not yet written to a permanent database table.
