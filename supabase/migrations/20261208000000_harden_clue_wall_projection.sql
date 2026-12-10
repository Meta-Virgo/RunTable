-- Harden clue_walls so hidden clues and keeperNote are redacted server-side
-- before crossing the network boundary to non-keeper room participants.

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
      from public.characters
      where characters.room_id = p_room_id
        and characters.user_id = v_user_id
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

revoke execute on function public.get_room_clue_wall(uuid) from public;
revoke execute on function public.get_room_clue_wall(uuid) from anon;
grant execute on function public.get_room_clue_wall(uuid) to authenticated;

-- Restrict direct table SELECT/INSERT/UPDATE on clue_walls to the room Keeper
-- so players must read redacted projections through get_room_clue_wall().
drop policy if exists "Allow read access for room participants" on public.clue_walls;
create policy "Allow read access for room keeper"
on public.clue_walls
for select
to authenticated
using (
  exists (
    select 1
    from public.rooms
    where rooms.id = clue_walls.room_id
      and rooms.kp_id = (select auth.uid())
  )
);

drop policy if exists "Allow insert access for room participants" on public.clue_walls;
create policy "Allow insert access for room keeper"
on public.clue_walls
for insert
to authenticated
with check (
  exists (
    select 1
    from public.rooms
    where rooms.id = clue_walls.room_id
      and rooms.kp_id = (select auth.uid())
  )
);

drop policy if exists "Allow update access for room participants" on public.clue_walls;
create policy "Allow update access for room keeper"
on public.clue_walls
for update
to authenticated
using (
  exists (
    select 1
    from public.rooms
    where rooms.id = clue_walls.room_id
      and rooms.kp_id = (select auth.uid())
  )
)
with check (
  exists (
    select 1
    from public.rooms
    where rooms.id = clue_walls.room_id
      and rooms.kp_id = (select auth.uid())
  )
);

notify pgrst, 'reload schema';
