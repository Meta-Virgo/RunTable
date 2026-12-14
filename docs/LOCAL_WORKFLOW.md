# RunTable local workflow

This repo is wired for a local edit -> typecheck/test/build -> push to GitHub `main` -> GitHub Actions auto-deploy to `Line_00` (`https://trpgtool.monocanto.com`) + Supabase Edge Functions (`ask-ai`, `livekit-token`, `music-proxy`).

## First-time setup

```powershell
.\scripts\setup_local.ps1
```

Keep frontend public variables and backend secrets strictly separated (never commit real secrets to Git):

1. **Root `.env`** (from `.env.example`, public `VITE_*` client build/runtime values only):

   ```env
   VITE_SUPABASE_URL=https://ejuwvqjaserearyvohxw.supabase.co
   VITE_SUPABASE_ANON_KEY=...
   VITE_LIVEKIT_URL=...
   ```

   Use the Supabase publishable/anon key for `VITE_SUPABASE_ANON_KEY`; never place service-role or upstream AI/LiveKit API secrets in any `VITE_` variable.

2. **Backend `supabase/.env.local`** (from `supabase/.env.example`, read only by local Vite `serve` middleware and `.\scripts\deploy_supabase.ps1`):

   ```env
   LIVEKIT_API_KEY=...
   LIVEKIT_API_SECRET=...
   APP_ORIGIN=https://trpgtool.monocanto.com
   AI_API_URL=https://api.deepseek.com/chat/completions
   AI_API_KEY=...
   DEEPSEEK_API_KEY=...
   DEEPSEEK_MODEL=deepseek-chat
   ```

   Voice room tokens are minted by the Supabase Edge Function `livekit-token` (override with `VITE_VOICE_TOKEN_ENDPOINT=/api/token` only if testing the local Vite middleware).

3. **GitHub Actions deploy secrets** (`.github/workflows/deploy.yml`):
   - `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_LIVEKIT_URL`
   - `DEPLOY_SSH_KEY`, `DEPLOY_HOST`, `DEPLOY_USER`, **`DEPLOY_KNOWN_HOSTS`** (pinned SSH host public key; dynamic `ssh-keyscan` is forbidden)

## Daily development

```powershell
npm run dev
```

Open `http://localhost:5173`.

## Publish to GitHub main

Stage your intended changes first, then publish:

```powershell
git add <files>
.\scripts\publish_main.ps1 -Message "Describe the change"
```

Pass `-StageAll` only when you explicitly intend to stage every modified/untracked file. Before committing and pushing, the script fetches/fast-forwards `origin/main` and always runs `npm run typecheck`, `npx vitest run`, and `npm run build`.

## Supabase deploy

```powershell
.\scripts\deploy_supabase.ps1
```

The script links project `ejuwvqjaserearyvohxw` (`TRPG-Live-Singapore`, `ap-southeast-1`), syncs Edge Function secrets from process env or `supabase/.env.local` (with root `.env` fallback), pushes `supabase/migrations/`, and deploys `ask-ai`, `livekit-token`, and `music-proxy`.
