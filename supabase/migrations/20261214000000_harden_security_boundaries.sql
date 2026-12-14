-- Harden database security boundaries across module templates, profiles,
-- daily_activities, characters, clue_walls, and room session snapshots.
--
-- Summary of changes:
-- 1. Drop unauthenticated public.replace_user_module_template_characters() and
--    rebuild app_private.upsert_user_module_template_characters() with owner/service_role
--    checks, anti "-1-1-1" key-drift logic, and revoked client execute grants.
-- 2. Protect privileged public.profiles columns (is_vip, level, experience, user_code)
--    via a SECURITY INVOKER BEFORE INSERT/UPDATE trigger keyed on current_user so
--    SECURITY DEFINER RPCs (handle_heartbeat / claim_experience) and service_role continue
--    to work without interference.
-- 3. Remove direct client INSERT/UPDATE access on public.daily_activities (all writes
--    go through SECURITY DEFINER RPCs handle_heartbeat / claim_experience).
-- 4. Tighten public.characters INSERT/UPDATE RLS policies and room_id/user_id guard
--    trigger so arbitrary room attachment and ownership transfer are blocked.
-- 5. Switch public.get_room_clue_wall() participant authorization from characters.room_id
--    to rooms.kp_id / active public.room_members.
-- 6. Redact KP-sensitive NPC/monster fields (notes, backstory, spells, items, skills,
--    stats, inventory) for non-keeper callers in app_private.get_room_session_snapshot().

-- ============================================================================
-- 1. Module template characters: drop exposed helper & harden app_private RPC
-- ============================================================================

drop function if exists public.replace_user_module_template_characters(uuid, jsonb);

create or replace function app_private.upsert_user_module_template_characters(
  p_template_id uuid,
  p_characters jsonb default '[]'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_user_id uuid := auth.uid();
  v_character jsonb;
  v_index integer := 0;
  v_character_type text;
  v_name text;
  v_key text;
  v_final_key text;
  v_suffix integer;
  v_used_keys text[] := '{}'::text[];
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    if v_user_id is null then
      raise exception 'Unauthorized';
    end if;

    if not exists (
      select 1
      from public.module_templates template
      where template.id = p_template_id
        and template.created_by_user_id = v_user_id
    ) then
      raise exception 'Only the module owner can modify module characters';
    end if;
  end if;

  if p_characters is not null and jsonb_typeof(p_characters) <> 'array' then
    raise exception 'Invalid module characters';
  end if;

  delete from public.module_template_characters
  where template_id = p_template_id;

  for v_character in
    select value
    from jsonb_array_elements(coalesce(p_characters, '[]'::jsonb))
  loop
    v_index := v_index + 1;
    v_character_type := coalesce(v_character->>'character_type', v_character->>'characterType');

    if v_character_type not in ('npc', 'monster') then
      raise exception 'Invalid module character type';
    end if;

    if jsonb_typeof(coalesce(v_character->'payload', '{}'::jsonb)) <> 'object' then
      raise exception 'Invalid module character payload';
    end if;

    v_name := trim(coalesce(v_character->'payload'->>'name', ''));
    v_key := lower(regexp_replace(
      coalesce(nullif(trim(v_character->>'key'), ''), nullif(v_name, ''), 'character-' || v_index::text),
      '[^[:alnum:]]+',
      '-',
      'g'
    ));
    v_key := trim(both '-' from v_key);
    if v_key = '' then
      v_key := 'character-' || v_index::text;
    end if;

    -- Keep stable template_character_key across repeated saves; only append a
    -- numeric suffix when two characters in the same template normalize to the same key.
    v_final_key := v_key;
    v_suffix := v_index;
    while v_final_key = any(v_used_keys) loop
      v_final_key := v_key || '-' || v_suffix::text;
      v_suffix := v_suffix + 1;
    end loop;
    v_used_keys := array_append(v_used_keys, v_final_key);

    insert into public.module_template_characters (
      template_id,
      template_character_key,
      character_type,
      payload,
      display_order
    )
    values (
      p_template_id,
      v_final_key,
      v_character_type,
      coalesce(v_character->'payload', '{}'::jsonb),
      coalesce((v_character->>'display_order')::integer, v_index)
    );
  end loop;
end;
$$;

-- Outer public.create_user_module_template / public.update_user_module_template are
-- SECURITY DEFINER and call this helper internally; clients must not invoke it directly.
revoke all on function app_private.upsert_user_module_template_characters(uuid, jsonb)
  from public, anon, authenticated;

-- ============================================================================
-- 2. Protect privileged public.profiles fields & lock down public.daily_activities
-- ============================================================================

-- Intentionally SECURITY INVOKER so current_user reflects the role executing DML:
-- - Direct PostgREST client calls run as 'authenticated' (or 'anon') -> fields locked.
-- - SECURITY DEFINER RPCs (e.g. claim_experience, handle_new_user) run as 'postgres' -> allowed.
-- - Server/admin clients run as 'service_role' or 'postgres' -> allowed.
create or replace function app_private.guard_profile_privileged_columns()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.is_vip := false;
      new.level := 1;
      new.experience := 0;
    elsif tg_op = 'UPDATE' then
      new.is_vip := old.is_vip;
      new.level := old.level;
      new.experience := old.experience;
      new.user_code := old.user_code;
      new.created_at := old.created_at;
    end if;
  end if;

  return new;
end;
$$;

revoke all on function app_private.guard_profile_privileged_columns()
  from public, anon, authenticated;

drop trigger if exists trg_guard_profile_privileged_columns on public.profiles;
create trigger trg_guard_profile_privileged_columns
before insert or update on public.profiles
for each row
execute function app_private.guard_profile_privileged_columns();

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
on public.profiles
for update
to authenticated
using ((select auth.uid()) = id)
with check ((select auth.uid()) = id);

-- daily_activities is only written by SECURITY DEFINER RPCs (handle_heartbeat / claim_experience).
drop policy if exists "Users can insert own daily activities" on public.daily_activities;
drop policy if exists "Users can update own daily activities" on public.daily_activities;
revoke insert, update, delete on table public.daily_activities from anon, authenticated;
grant select on table public.daily_activities to authenticated;

-- ============================================================================
-- 3. Tighten public.characters room_id write boundaries & ownership integrity
-- ============================================================================

drop policy if exists "Users can create characters" on public.characters;
create policy "Users can create characters"
on public.characters
for insert
to authenticated
with check (
  (select auth.uid()) = user_id
  and (
    room_id is null
    or (
      exists (
        select 1
        from public.rooms r
        where r.id = characters.room_id
          and r.status not in ('archived', 'completed')
      )
      and (
        app_private.is_room_keeper(room_id, (select auth.uid()))
        or app_private.is_active_room_member(room_id, (select auth.uid()))
      )
    )
  )
);

drop policy if exists "Owner or KP can update characters" on public.characters;
create policy "Owner or KP can update characters"
on public.characters
for update
to authenticated
using (
  (select auth.uid()) = user_id
  or app_private.is_room_keeper(room_id, (select auth.uid()))
)
with check (
  room_id is null
  or app_private.is_room_keeper(room_id, (select auth.uid()))
  or (
    (select auth.uid()) = user_id
    and app_private.is_active_room_member(room_id, (select auth.uid()))
  )
);

-- Guard direct client UPDATEs against changing character ownership or binding a
-- character into an archived/completed room while still allowing owners to edit
-- existing character sheets whose room later completed.
create or replace function app_private.guard_character_update_boundaries()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if new.user_id is distinct from old.user_id then
      raise exception 'Cannot transfer character ownership';
    end if;

    if new.room_id is not null and new.room_id is distinct from old.room_id then
      if not exists (
        select 1
        from public.rooms r
        where r.id = new.room_id
          and r.status not in ('archived', 'completed')
      ) then
        raise exception 'Room is not joinable';
      end if;
    end if;
  end if;

  return new;
end;
$$;

revoke all on function app_private.guard_character_update_boundaries()
  from public, anon, authenticated;

drop trigger if exists trg_guard_character_update_boundaries on public.characters;
create trigger trg_guard_character_update_boundaries
before update on public.characters
for each row
execute function app_private.guard_character_update_boundaries();

-- ============================================================================
-- 4. Authorize public.get_room_clue_wall via rooms.kp_id / active room_members
-- ============================================================================

create or replace function public.get_room_clue_wall(p_room_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_is_keeper boolean := false;
  v_is_participant boolean := false;
  v_content jsonb;
  v_raw_clues jsonb;
  v_filtered_clues jsonb;
begin
  if v_user_id is null then
    raise exception 'Unauthorized';
  end if;

  select exists (
    select 1
    from public.rooms
    where rooms.id = p_room_id
      and rooms.kp_id = v_user_id
  ) into v_is_keeper;

  if not v_is_keeper then
    select exists (
      select 1
      from public.room_members rm
      where rm.room_id = p_room_id
        and rm.user_id = v_user_id
        and rm.status = 'active'
    ) into v_is_participant;

    if not v_is_participant then
      raise exception 'Not allowed to read clue wall';
    end if;
  end if;

  select content
  into v_content
  from public.clue_walls
  where room_id = p_room_id;

  if v_content is null then
    return jsonb_build_object('version', 1, 'clues', '[]'::jsonb);
  end if;

  if v_is_keeper then
    return v_content;
  end if;

  v_raw_clues := case
    when jsonb_typeof(v_content) = 'array' then v_content
    when jsonb_typeof(v_content -> 'clues') = 'array' then v_content -> 'clues'
    else '[]'::jsonb
  end;

  select coalesce(
    jsonb_agg(
      jsonb_set(
        jsonb_set(
          clue,
          '{keeperNote}',
          'null'::jsonb,
          true
        ),
        '{evidenceLinks}',
        coalesce(
          (
            select jsonb_agg(link)
            from jsonb_array_elements(
              case
                when jsonb_typeof(clue -> 'evidenceLinks') = 'array'
                  then clue -> 'evidenceLinks'
                else '[]'::jsonb
              end
            ) as link
            where coalesce(link ->> 'visibility', 'public') = 'public'
          ),
          '[]'::jsonb
        ),
        true
      )
    ),
    '[]'::jsonb
  )
  into v_filtered_clues
  from jsonb_array_elements(v_raw_clues) as clue
  where coalesce(clue ->> 'status', 'active') = 'active'
    and coalesce(clue ->> 'visibility', 'hidden') = 'revealed';

  return jsonb_build_object('version', 1, 'clues', v_filtered_clues);
end;
$$;

revoke all on function public.get_room_clue_wall(uuid) from public, anon;
grant execute on function public.get_room_clue_wall(uuid) to authenticated;

-- ============================================================================
-- 5. Redact KP-sensitive NPC/monster fields for non-keepers in room snapshot RPC
-- ============================================================================
-- Note: Direct SELECT RLS on public.characters remains row-scoped to owner / room KP /
-- active room_members because non-keeper clients still resolve visible NPC/monster token
-- labels and avatars in realtime/fallback flows; full column-level isolation for direct
-- table reads would require routing all room character fetches through a dedicated view/RPC.

create or replace function app_private.get_room_session_snapshot(
  p_room_id uuid,
  p_current_user_id uuid,
  p_limit integer default 50
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_is_keeper boolean := false;
  v_limit integer := least(100, greatest(1, coalesce(p_limit, 50)));
  v_room jsonb;
  v_characters jsonb;
  v_members jsonb;
  v_logs jsonb;
  v_log_count integer;
begin
  if v_user_id is null then
    raise exception 'Unauthorized';
  end if;

  v_is_keeper := app_private.is_room_keeper(p_room_id, v_user_id);

  if not v_is_keeper
     and not app_private.is_active_room_member(p_room_id, v_user_id) then
    raise exception 'Not allowed to load room session';
  end if;

  select jsonb_build_object(
    'id', room.id,
    'created_at', room.created_at,
    'kp_id', room.kp_id,
    'title', room.title,
    'description', room.description,
    'status', room.status,
    'room_number', room.room_number,
    'has_password', room.has_password,
    'last_active_at', room.last_active_at,
    'bg_music_url', room.bg_music_url,
    'cover_image_url', room.cover_image_url,
    'type', room.type,
    'is_music_playing', room.is_music_playing,
    'music_track_index', room.music_track_index
  )
  into v_room
  from public.rooms room
  where room.id = p_room_id;

  select coalesce(
    jsonb_agg(
      case
        when v_is_keeper or character.type = 'investigator' then to_jsonb(character)
        else jsonb_build_object(
          'id', character.id,
          'created_at', character.created_at,
          'updated_at', character.updated_at,
          'user_id', character.user_id,
          'room_id', character.room_id,
          'name', character.name,
          'type', character.type,
          'role', character.role,
          'avatar_url', character.avatar_url,
          'theme_color', character.theme_color,
          'inventory', null,
          'info', jsonb_build_object(
            'job', coalesce(character.info->>'job', ''),
            'age', coalesce(character.info->>'age', ''),
            'sex', coalesce(character.info->>'sex', '')
          ),
          'stats', '{}'::jsonb
        )
      end
      order by character.created_at
    ),
    '[]'::jsonb
  )
  into v_characters
  from public.characters character
  where character.room_id = p_room_id;

  select coalesce(
    jsonb_agg(to_jsonb(member) order by member.role, member.joined_at),
    '[]'::jsonb
  )
  into v_members
  from public.room_members member
  where member.room_id = p_room_id;

  with latest_messages as (
    select message.*
    from public.messages message
    where message.room_id = p_room_id
      and (
        message.recipient_id is null
        or message.user_id = v_user_id
        or message.recipient_id = v_user_id
        or v_is_keeper
      )
    order by message.created_at desc
    limit v_limit
  ),
  ordered_messages as (
    select *
    from latest_messages
    order by created_at asc
  )
  select
    coalesce(
      jsonb_agg(app_private.map_message_row_for_client(ordered_messages, p_current_user_id)),
      '[]'::jsonb
    ),
    count(*)
  into v_logs, v_log_count
  from ordered_messages;

  return jsonb_build_object(
    'room', v_room,
    'characters', v_characters,
    'room_members', v_members,
    'logs', v_logs,
    'has_more_logs', v_log_count = v_limit
  );
end;
$$;

revoke all on function app_private.get_room_session_snapshot(uuid, uuid, integer) from public;
grant execute on function app_private.get_room_session_snapshot(uuid, uuid, integer) to authenticated;

notify pgrst, 'reload schema';
