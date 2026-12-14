# Supabase Manual Scripts (Archive & Diagnostics)

> **Important**: All database schema, RLS policy, trigger, and RPC changes MUST live in [`../migrations/`](../migrations/) and be applied via `supabase db push` (or `.\scripts\deploy_supabase.ps1`). Never manage production schema state from ad-hoc SQL files in this directory.

## Deprecated & Blocked Legacy Scripts (DO NOT RUN)

The following files are retained strictly as historical references and begin with an explicit `RAISE EXCEPTION` guard so accidental execution in the Supabase SQL Editor aborts immediately:

- `db_schema.sql` — Legacy greenfield schema containing `DROP TABLE ... CASCADE` and obsolete permissive RLS policies.
- `apply_migration.sql` — Pre-CLI level/friendship patch that reintroduces direct client writes to `daily_activities` and outdated policies.
- `fix_rls_policy.sql` — Legacy `characters` UPDATE policy superseded by `20261214000000_harden_security_boundaries.sql`.
- `fix_pc_retract.sql` — Legacy `messages` DELETE policy superseded by `20260603000000_add_room_members.sql`.
- `optimize_db.sql` — Legacy index & trigger patch that omits `SET search_path = public` on `SECURITY DEFINER` triggers.

## Diagnostic / One-Off Maintenance Scripts

- `check_profiles_policies.sql` — Read-only `SELECT` query inspecting `pg_policies` for `public.profiles`.
- `fix_legacy_supabase_storage_urls.sql` — Read-only diagnostic queries (with commented-out optional cleanup blocks) for auditing legacy Storage URLs.
- `fix_sequences.sql` — Maintenance snippet for syncing `user_code` / `room_number` sequences after manual test data deletion (run only intentionally).
