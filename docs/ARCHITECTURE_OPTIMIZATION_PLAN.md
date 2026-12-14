# Architecture Optimization Plan

Date: 2026-06-16

## Current Judgment

The architecture is now good enough for this pass. The main domain flows have deepened modules around 广场信息流, 大厅目录, 跑团指令, 个人大厅摘要, 调查员库, 好友 / 个人资料, 角色生命周期, 房间工具, 房间会话 Chat Surface, and 房间会话动作.

The remaining large files are mostly orchestration modules or dense view implementations whose current interfaces are earning their keep. By the deletion test, deleting the new modules would spread behavior back across callers; deleting the remaining shells would mostly move coordination elsewhere. Future work should deepen a module only when a product change reveals repeated knowledge or a second adapter at an existing seam.

2026-12-14 update: completed the security-boundary, initial-bundle, and operational-hardening pass. Added `supabase/migrations/20261214000000_harden_security_boundaries.sql` (removing unauthenticated `replace_user_module_template_characters`, stabilizing `app_private.upsert_user_module_template_characters`, protecting `profiles` privileged columns and `daily_activities`, tightening `characters` `room_id` RLS, switching `get_room_clue_wall` to `room_members`, and redacting NPC/monster secrets for players in `get_room_session_snapshot`). Extracted lazy voice shells (`components/voice/VoiceRoomShell.tsx`, `SidebarVoiceSection.tsx`), split `vendor-konva` and `vendor-yjs`, fixed Rollup `commonjsHelpers` placement into `vendor-react`, and lazy-loaded non-initial lobby/editor surfaces to eliminate >1.4 MB of initial JS/CSS preloads. Hardened `livekit-token`, `ask-ai`, `music-proxy`, clue wall player sync (`useRoomToolsState(roomId, isKP)`), global presence sync scoping, chunk-load retry (`utils/lazyWithRetry.ts`), and CI/CD workflows.

2026-06-16 update: the newest product change around 桌面 / 地图画布 made one new shallow module visible. `components/tabletop/TabletopCanvas.tsx` was carrying viewport cache parsing, pointer projection, zoom anchoring, text draft sizing, draft shape geometry, and map-tile hit testing in the JSX event implementation. Those rules now sit behind `components/tabletop/tabletopCanvasModel.ts`, with `components/tabletop/tabletopCanvasModel.test.ts` as the interface test surface. The Supabase schema pass also added `supabase/migrations/20260616070439_harden_public_api_and_indexes.sql` to preserve current public API hardening and advisor-driven index fixes in migration history.

## Completed Deepening

| Status | Area | Modules | Result |
| --- | --- | --- | --- |
| Done | 广场信息流 | `hooks/useSquareExperience.ts`, `hooks/useSquareFeed.ts`, `hooks/useSquareComments.ts`, `hooks/useSquareNotifications.ts`, `hooks/useSquareProfilePanel.ts` | Channel loading, post actions, comments, notifications, profile panel, and deletion confirmation are gathered behind one experience module. |
| Done | 大厅目录 | `hooks/useLobbyCatalog.ts`, `services/lobbyCatalogModel.ts` | Callers no longer build character-room ids manually; room filtering and room-change application live in the catalog model. |
| Done | 跑团指令 | `services/tabletopCommandExecutor.ts`, `hooks/useTabletopCommands.ts` | Command execution moved out of hook placement into a service module; the old hook path remains as a compatibility re-export. |
| Done | 个人大厅摘要 | `services/profileHistoryModel.ts`, `services/homeProfileModel.ts`, `services/squareProfileModel.ts` | Player/KP history assembly is shared, so profile history behavior has one test surface. |
| Done | 房间工具 | `services/roomToolsModel.ts`, `hooks/useRoomToolsState.ts` | Tool persistence parsing, tag normalization, and local time conversion are concentrated outside the UI. |
| Done | 房间会话动作 | `hooks/roomSessionRemoteAdapters.ts`, `hooks/useRoomSessionState.ts` | Remote adapters are created at one seam instead of being wired directly across the session hook. |
| Done | 房间会话 Chat Surface | `components/ChatArea.tsx`, `components/chat/*` | Message log rendering, composer behavior, AI assistant, and profile display now sit behind focused view modules. |
| Done | 房间辅助弹窗 | `components/modals/*`, `components/AppLazyComponents.ts` | Room information, character editing, status, story report, and conclusion modals now live in independent lazy-loaded modules instead of a broad modal drawer. |
| Done | 好友 / 个人资料 Social Surface | `components/Friends.tsx`, `services/friendsModel.ts`, `services/friendsRepository.ts`, `services/homeProfileModel.ts`, `services/friendsProfileRepository.ts` | Friend profile history reuses the shared 个人大厅摘要 history model directly; friend search/request/delete behavior now sits behind a tested social model and repository. |
| Done | 角色生命周期 Import Model | `services/characterImportModel.ts`, `components/modals/CharacterModal.tsx` | `.st` import aliases and skill/stat parsing now have one tested model instead of living inside the character modal JSX. |
| Done | 桌面 / 地图画布 Interaction Model | `components/tabletop/TabletopCanvas.tsx`, `components/tabletop/tabletopCanvasModel.ts` | Viewport restore, pointer projection, anchored zoom, draft shape geometry, text sizing, and map tile targeting now have one pure interface and direct tests. |
| Done | Supabase Public API / Schema Hardening | `supabase/migrations/20260616070439_harden_public_api_and_indexes.sql` | Advisor-driven foreign-key indexes, clue wall RLS performance shape, storage listing policy removal, and SECURITY DEFINER execute grants are recorded in schema history. |
| Done | 核心壳层、语音生命周期与非阻塞反馈 | `components/ErrorBoundary.tsx`, `components/FeedbackProvider.tsx`, `components/RoomHeader.tsx`, `hooks/useRoomVoiceSession.ts`, `App.tsx`, `index.tsx` | Removed 2s startup delay, fixed voice remount & view-switch audio drop, added listen-only mic fallback, added ErrorBoundaries, replaced blocking `alert()` calls with Toast notifications, and hardened async `try/finally` liveness. |
| Done | 跑团桌面实体级 Yjs CRDT 与乐观 Token 移动 | `services/tabletopYjs.ts`, `hooks/useTabletopRoom.ts` | Upgraded Yjs doc to backwards-compatible entity-level `Y.Map` buckets, fixed remote broadcast/persist echo loop with explicit `"remote"` origin, added unmount/`pagehide` persist flush, and made token moves optimistic with rollback. |
| Done | 聊天/投骰乐观发送、CoC 骰点演出与点命令补全 | `hooks/roomSessionMessages.ts`, `hooks/useRoomRealtime.ts`, `components/chat/ChatLogViewport.tsx`, `components/chat/chatCommandHints.ts`, `components/chat/ChatComposer.tsx` | Added `clientMutationId` optimistic delivery + retry, restrained `prefers-reduced-motion`-aware critical hitstop/impact-frame feedback, and `.` dot-command progressive disclosure with character skill autocomplete. |
| Done | Konva 战术画布拆解、性能与交互容错 | `components/tabletop/TabletopCanvas.tsx`, `TabletopGridLayer.tsx`, `TabletopFogNode.tsx`, `TabletopShapeNode.tsx`, `TabletopTokenNode.tsx` | Decomposed `TabletopCanvas.tsx` (2,176 -> 1,323 lines), replaced multi-line grid with single Konva `Shape`, memoized entity nodes, added scale-adaptive `hitSlop`, and removed 6 orphaned legacy `components/scene/*` & `useRoomScenes.ts` files. |
| Done | 线索墙 Supabase 持久化与实时同步 | `services/clueWallRepository.ts`, `hooks/useRoomToolsState.ts`, `components/RoomTools.tsx` | Wired `public.clue_walls` fetch/upsert + Realtime sync with localStorage cache fallback, sync status pill, Undo toast on clue deletion, and authoritative server-projection reconciliation for players (`isKP`-aware). |
| Done | 数据库安全边界与 Edge Functions 加固 | `supabase/migrations/20261214000000_harden_security_boundaries.sql`, `supabase/functions/*`, `server/livekitToken.ts`, `services/musicCatalog.ts` | Closed unauthenticated module character RPC, locked privileged `profiles` columns & `daily_activities`, enforced `room_members` checks on `characters`/`get_room_clue_wall`/`livekit-token`, redacted NPC/monster snapshot fields for players, added AI & music-proxy quotas/timeouts/auth, and removed untrusted third-party music proxies. |
| Done | 首屏分包重构、语音壳层懒加载与 ChunkLoadError 容错 | `components/voice/*`, `components/AppLazyComponents.ts`, `components/Home.tsx`, `components/Sidebar.tsx`, `components/moduleMarketplace/UserModuleUploadDialog.tsx`, `utils/lazyWithRetry.ts`, `vite.config.ts` | Eliminated initial HTML preloading of `vendor-livekit`, `vendor-markdown`, `vendor-konva`, and `vendor-yjs` (~1.47 MB saved on initial lobby load), decoupled `Home` tabs/modals & scene canvas editor, added single-reload chunk recovery, and scoped global presence updates out of active rooms. |

## Completed Candidates

### 1. 广场信息流 View Modules

Recommendation: Strong

Files: `components/Square.tsx`, new `components/square/*` modules

Problem: `Square.tsx` still contains the channel sidebar, composer, post list, notification menu, profile modal, post detail modal, confirmation dialog, and time/markdown helpers in one file. The domain workflow is now behind `useSquareExperience`, but the view implementation is still shallow: deleting a local JSX block would move its complexity back into the main file instead of revealing a deeper interface.

Solution: Extract cohesive presentational modules with narrow props. Start with the post detail modal and deletion confirmation, then continue with the post list, composer, notification menu, and profile modal.

Benefit: Better locality for visual bugs, smaller interfaces for future AI/code review navigation, and safer tests because `Square.tsx` can be tested as orchestration while submodules can be tested as rendering surfaces.

Status: Done for this pass.

Progress:

- 2026-06-09: Extracted post detail and deletion confirmation into `components/square/SquarePostDetailModal.tsx` and `components/square/SquareConfirmDialog.tsx`; moved shared time formatting to `components/square/squareTime.ts`. `components/Square.tsx` dropped from about 1384 lines to about 963 lines.
- 2026-06-09: Extracted channel sidebar, composer, notification menu, post list, and profile modal into `components/square/*`. `components/Square.tsx` is now about 289 lines and acts primarily as the 广场信息流 orchestration module.

### 2. 首页 / 大厅 Shell

Recommendation: Strong

Files: `components/Home.tsx`, candidate `components/home/*` modules

Problem: `Home.tsx` still mixes 大厅目录 controls, room creation/editing, 调查员库, friends/profile tabs, account security, history modal, and header scroll behavior. Several deeper modules exist, but their leverage is diluted because the caller still coordinates many unrelated local states.

Solution: Extract a home shell interface for tab/navigation/header behavior, then move rooms, investigators, profile, and history views behind separate modules.

Benefit: More locality around 大厅目录 and 个人大厅摘要 bugs; easier to add a new lobby tab without touching room creation or profile editing state.

Status: Done for this pass.

Progress:

- 2026-06-09: Extracted top/mobile navigation into `components/home/HomeNavigation.tsx`, keeping tab selection and friend-request badge behavior behind one view module.
- 2026-06-09: Extracted the personal history modal into `components/home/HomeHistoryModal.tsx`; moved character-display selection into the shared `services/profileHistoryModel.ts` so 首页 / 大厅 Shell and 广场信息流 share the same history display rules. `components/Home.tsx` is now about 981 lines, down from about 1291.
- 2026-06-09: Extracted the 大厅目录 rendering surface into `components/home/HomeLobbyView.tsx`, including search, filters, create-room form, loading state, and room grid. `components/Home.tsx` is now about 858 lines.
- 2026-06-10: Re-audit found the remaining `components/Home.tsx` responsibilities are mostly shell coordination for tabs, profile/account state, 调查员库 actions, and modal ownership. No strong deletion-test candidate remains without a new product change.

### 3. 房间会话 Chat Surface

Recommendation: Strong

Files: `components/ChatArea.tsx`, candidate `components/chat/*` modules

Problem: `ChatArea.tsx` mixes message rendering, dice controls, private-recipient selection, image paste/drop, AI assistant modal, profile lookup, quote state, and infinite-scroll behavior. 跑团指令 is already separate, but the room chat surface remains a broad view implementation.

Solution: Extract message rendering, chat composer, dice controls, AI modal, and profile modal. Keep message sending and dice rolling as explicit props from 房间会话.

Benefit: Better locality for UI regressions and a clearer test surface for message rendering versus composer behavior.

Status: Done for this pass.

Progress:

- 2026-06-09: Extracted user profile and AI assistant modals into `components/chat/ChatUserProfileModal.tsx` and `components/chat/ChatAiAssistantModal.tsx`, narrowing `components/ChatArea.tsx` to chat surface orchestration for those flows. `components/ChatArea.tsx` is now about 1225 lines, down from about 1336.
- 2026-06-09: Extracted message log rendering into `components/chat/ChatLogViewport.tsx`. Infinite scroll, long-press actions, dice/system log rendering, quote actions, delete actions, and profile-entry affordances now have a focused rendering module.
- 2026-06-09: Extracted the composer into `components/chat/ChatComposer.tsx`, including draft text, image paste/drop, dice controls, attribute/skill checks, private recipients, story report entry, and AI assistant state. `components/ChatArea.tsx` is now about 198 lines and acts as the 房间会话 chat shell.

### 4. 房间辅助弹窗

Recommendation: Strong

Files: `components/Modals.tsx`, `components/modals/*`, `components/AppLazyComponents.ts`

Problem: `components/Modals.tsx` was acting as a general modal drawer: room information, 角色生命周期 editing, quick status adjustment, story report preview, and conclusion settlement lived in one module. This made small modal changes load and navigate unrelated implementation.

Solution: Move the independent room information, 角色生命周期 editing, status, story report, and conclusion modals into their own modules and point lazy imports directly at those modules.

Benefit: Better locality for modal UI changes and better bundle leverage. The production build now emits `ModuleModal`, `CharacterModal`, `StatusModal`, `StoryModal`, and `ConclusionModal` as independent chunks, and the broad `Modals` drawer has been deleted.

Status: Done for this pass.

Progress:

- 2026-06-09: Extracted `components/modals/StatusModal.tsx`, `components/modals/StoryModal.tsx`, and `components/modals/ConclusionModal.tsx`; updated `components/AppLazyComponents.ts` to lazy-load each directly. `components/Modals.tsx` is now about 997 lines.
- 2026-06-10: Extracted `.st` character import parsing into `services/characterImportModel.ts` with `services/characterImportModel.test.ts`. `components/Modals.tsx` is now about 907 lines, and the character modal only applies an import result instead of owning alias tables and parsing rules.
- 2026-06-10: Extracted `components/modals/ModuleModal.tsx` and `components/modals/CharacterModal.tsx`; updated `components/AppLazyComponents.ts` and `components/Home.tsx` to import them directly. `components/Modals.tsx` was deleted.

### 5. 桌面 / 地图画布 Interaction Model

Recommendation: Strong

Files: `components/tabletop/TabletopCanvas.tsx`, `components/tabletop/tabletopCanvasModel.ts`, `components/tabletop/tabletopCanvasModel.test.ts`

Problem: `TabletopCanvas.tsx` mixed Konva rendering with viewport cache parsing, pointer projection, zoom anchoring, text draft sizing, draft shape geometry, and map tile hit testing. Deleting any one helper would spread the same geometry knowledge back into event handlers.

Solution: Extract the pure canvas interaction rules into a tested model module and keep the React module focused on event wiring and rendering.

Benefit: Better locality for 桌面 / 地图画布 interaction bugs; tests hit one interface without mounting Konva; future tools can reuse coordinate and draft logic without widening the JSX module.

Status: Done for this pass.

Progress:

- 2026-06-16: Added `components/tabletop/tabletopCanvasModel.ts` and `components/tabletop/tabletopCanvasModel.test.ts`; `TabletopCanvas.tsx` now calls the model for viewport keys, saved viewport parsing, fit/zoom, pointer-to-world projection, text draft sizing, drawn-shape drafts, and map tile targeting.

### 6. Supabase Public API / Schema Hardening

Recommendation: Strong

Files: `supabase/migrations/20260616070439_harden_public_api_and_indexes.sql`

Problem: The live schema already had the intended security posture, but migration history did not preserve the latest advisor-driven indexes and public API hardening decisions. That made the database structure shallow: the interface depended on remote state knowledge rather than a replayable migration.

Solution: Add a migration that records the current schema hardening: targeted foreign-key indexes, optimized clue wall RLS policies, storage object listing policy removal, and explicit SECURITY DEFINER execute grants.

Benefit: Better locality for Supabase schema drift; deploys can replay the same hardening; future reviews see why frontend-facing RPCs remain callable while trigger-only helpers do not.

Status: Done for this pass.

Progress:

- 2026-06-16: Verified public tables have RLS enabled, checked `security definer` execute privileges, checked storage policies, and verified the target indexes exist on the live `TRPG-Live` project. Kept the migration as schema history because the remote migration list does not yet include this hardening name.

## Future Watchlist

### 1. 房间会话 State Module

Recommendation: Worth exploring

Files: `hooks/useRoomSessionState.ts`, `hooks/roomSessionActions.ts`, `hooks/roomSessionMembers.ts`, `hooks/roomSessionModel.ts`

Problem: The remote adapter seam is better now, but the session hook still appears to be the place where multiple session concerns meet. Some of that is appropriate orchestration; the risk is letting it become a shallow pass-through over many helpers.

Solution: Re-audit after the view modules shrink. Only deepen if deletion tests show repeated session lifecycle knowledge across callers.

Benefit: Avoids unnecessary abstraction while keeping 房间会话动作 concentrated.

Status: Good enough now; revisit only when 房间会话 gains another adapter or repeated lifecycle knowledge appears outside the session modules.

### 2. 好友 / 个人资料 Social Surface

Recommendation: Worth exploring

Files: `components/Friends.tsx`, existing profile/history services

Problem: `Friends.tsx` still appears to mix friend list loading, friend requests, user search, profile resume/history panels, delete confirmation, and personal history display. Some of this may be a valid social surface, but the file is still broad enough that profile/history bugs require navigating unrelated friend-request UI.

Solution: Reuse the profile history display modules where possible, then split friend list/search/request/delete/profile-history surfaces only where the deletion test shows real locality gains.

Benefit: Better locality around personal history, friend deletion, and search-request interactions without prematurely inventing a new social-domain seam.

Status: Done for this pass.

Progress:

- 2026-06-09: Added `services/friendsProfileRepository.ts` over the shared 个人大厅摘要 history repository. `components/Friends.tsx` now loads profile history through `services/homeProfileModel.ts` and reuses `components/home/HomeHistoryModal.tsx` for the standalone history modal.
- 2026-06-10: Added `services/friendsModel.ts`, `services/friendsRepository.ts`, and `services/friendsModel.test.ts`. Friend list normalization, incoming request normalization, profile search, request cooldowns, existing-friendship notices, and friend request creation now have a tested interface outside the UI. `components/Friends.tsx` is now about 712 lines, down from about 1045.

### 3. 音乐目录 Playback Surface

Recommendation: Speculative

Files: `components/MusicPlayer.tsx`, `hooks/useMusicPlaybackController.ts`, `services/musicPlayback.ts`, `services/musicCatalog.ts`

Problem: `components/MusicPlayer.tsx` is still large, but the important playback behavior already sits behind `useMusicPlaybackController`, `services/musicPlayback.ts`, and `services/musicCatalog.ts`. A split based only on line count would mostly move JSX around without creating more leverage.

Solution: Leave it alone until playback gains a second adapter, repeated playlist parsing rules, or a new UI surface that needs the same 音乐目录 behavior.

Benefit: Avoids shallow modules while preserving locality around the existing playback and catalog seams.

Status: Watch only.

## Definition Of Done

For each slice:

- The changed module has a smaller interface or a clearer seam.
- Domain vocabulary from `CONTEXT.md` remains visible in names and documentation.
- Behavior is unchanged unless the slice explicitly says otherwise.
- Targeted tests pass.
- `npm run typecheck` passes.
- Full `npm test` and `npm run build` pass for broad slices.

## Verification Commands

```bash
npm test -- components/Square.test.tsx
npm run typecheck
npm test
npm run build
```

Latest verification: `npm run typecheck`, `npx vitest run`, and `npm run build` passed on 2026-12-14 after the security-boundary migration, Edge Function hardening, initial bundle splitting, clue-wall player retraction fix, chunk-retry wrapper, and CI/CD hardening pass. Latest full test run: 64 files, 285 tests.
