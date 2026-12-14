create table public.tour_protocol_results (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  tour_number integer not null check (tour_number between 1 and 9),
  entry_id uuid not null references public.tournament_entries(id) on delete cascade,
  roster_member_id uuid references public.tournament_roster_members(id) on delete cascade,
  weight_grams integer not null check (weight_grams >= 0),
  fish_count integer not null check (fish_count >= 0),
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique nulls not distinct (tournament_id, tour_number, entry_id, roster_member_id),
  check ((weight_grams = 0) = (fish_count = 0))
);

create table public.tour_protocol_revisions (
  id uuid primary key default gen_random_uuid(),
  result_id uuid not null references public.tour_protocol_results(id) on delete cascade,
  old_weight_grams integer not null,
  old_fish_count integer not null,
  changed_by uuid references auth.users(id) on delete set null,
  changed_at timestamptz not null default now()
);

alter table public.tour_protocol_results enable row level security;
alter table public.tour_protocol_revisions enable row level security;
revoke all on public.tour_protocol_results, public.tour_protocol_revisions from public, anon, authenticated;
grant select on public.tour_protocol_results to anon, authenticated;
grant select on public.tour_protocol_revisions to authenticated;
create policy tour_protocol_read on public.tour_protocol_results for select using (
  exists (select 1 from public.tournaments t where t.id = tournament_id and t.status <> 'draft')
  or public.is_organizer_or_admin()
);
create policy tour_protocol_history_read on public.tour_protocol_revisions for select using (
  public.is_organizer_or_admin()
);

create function public.save_tour_protocol_result(
  p_tournament_id uuid, p_tour_number integer, p_entry_id uuid, p_roster_member_id uuid,
  p_weight_grams integer, p_fish_count integer
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  tournament public.tournaments%rowtype;
  entry public.tournament_entries%rowtype;
  previous public.tour_protocol_results%rowtype;
  assigned_zone text;
  zoneless boolean;
  person_catch boolean;
begin
  if auth.uid() is null or not public.is_judge_or_above() then
    raise exception 'Нет доступа к вводу итогов';
  end if;
  select * into strict tournament from public.tournaments where id = p_tournament_id for share;
  select * into strict entry from public.tournament_entries
    where id = p_entry_id and tournament_id = p_tournament_id and status in ('registered', 'confirmed');
  if not exists (
    select 1 from jsonb_array_elements(tournament.format #> '{structure,tours}') as tour
    where (tour->>'number')::integer = p_tour_number
  ) then raise exception 'Тур не входит в формат'; end if;

  if tournament.format #>> '{catch,measure}' is distinct from 'weight'
    or coalesce((tournament.format #>> '{catch,species,enabled}')::boolean, false)
    or tournament.format #>> '{catch,minFishWeightG}' is not null
    or tournament.format #>> '{catch,bagLimit}' is not null
  then raise exception 'Для этого формата нужна запись каждой рыбы'; end if;

  zoneless := public.tournament_format_without_zones(tournament.format);
  person_catch := tournament.format #>> '{participants,catchUnit}' = 'athlete';
  if person_catch is distinct from (p_roster_member_id is not null) then
    raise exception 'Получатель результата не соответствует формату';
  end if;
  if person_catch and not exists (
    select 1 from public.tournament_roster_members
    where id = p_roster_member_id and entry_id = p_entry_id and role = 'athlete'
  ) then raise exception 'Спортсмен не входит в заявку'; end if;

  if not zoneless then
    if person_catch then
      select zone into assigned_zone from public.athlete_draws
      where tournament_id = p_tournament_id and roster_member_id = p_roster_member_id
        and tour_number = p_tour_number order by mini_number limit 1;
    else
      assigned_zone := entry.start_zone;
      if assigned_zone is not null and tournament.format #>> '{structure,zoneRotation}' in ('swap_pairs', 'cycle')
        and p_tour_number <> (tournament.format #>> '{structure,tours,0,number}')::integer
      then
        if tournament.format #>> '{structure,zoneRotation}' = 'swap_pairs' or (
          select (ordinality - 1) % 2 from jsonb_array_elements(tournament.format #> '{structure,tours}') with ordinality
          where (value->>'number')::integer = p_tour_number
        ) = 1 then
          assigned_zone := case assigned_zone when 'A' then 'B'::public.zone_code else 'A'::public.zone_code end;
        end if;
      end if;
    end if;
    if assigned_zone is null and (tournament.format #>> '{scoring,group}' = 'zone_tour'
      or not public.is_organizer_or_admin()) then
      raise exception 'Сначала назначьте фактическую зону';
    end if;
  end if;

  if not public.is_organizer_or_admin() then
    if tournament.status not in ('published', 'live') then raise exception 'Турнир закрыт для судьи'; end if;
    perform 1 from public.tournament_zone_judges
    where tournament_id = p_tournament_id and user_id = auth.uid()
      and zone::text is not distinct from assigned_zone and weighing_completed_at is null
    for share;
    if not found then raise exception 'Нет назначения или взвешивание закрыто'; end if;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_entry_id::text, 0));
  if exists (
    select 1 from public.catches c join public.mini_tours m on m.id = c.mini_tour_id
    where c.entry_id = p_entry_id and m.tour_number = p_tour_number
      and c.roster_member_id is not distinct from p_roster_member_id
  ) then raise exception 'Есть подробные записи по этому участнику и туру'; end if;

  select * into previous from public.tour_protocol_results
  where tournament_id = p_tournament_id and entry_id = p_entry_id and tour_number = p_tour_number
    and roster_member_id is not distinct from p_roster_member_id;

  if not found then
    insert into public.tour_protocol_results
      (tournament_id, tour_number, entry_id, roster_member_id, weight_grams, fish_count, created_by, updated_by)
    values (p_tournament_id, p_tour_number, p_entry_id, p_roster_member_id,
      p_weight_grams, p_fish_count, auth.uid(), auth.uid());
  elsif (previous.weight_grams, previous.fish_count) is distinct from (p_weight_grams, p_fish_count) then
    insert into public.tour_protocol_revisions (result_id, old_weight_grams, old_fish_count, changed_by)
    values (previous.id, previous.weight_grams, previous.fish_count, auth.uid());
    update public.tour_protocol_results set weight_grams = p_weight_grams, fish_count = p_fish_count,
      updated_by = auth.uid(), updated_at = now() where id = previous.id;
  end if;
end;
$$;

revoke all on function public.save_tour_protocol_result(uuid, integer, uuid, uuid, integer, integer) from public;
grant execute on function public.save_tour_protocol_result(uuid, integer, uuid, uuid, integer, integer) to authenticated;

create function public.reject_catch_with_tour_total()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.entry_id::text, 0));
  if exists (
    select 1 from public.tour_protocol_results p
    join public.mini_tours m on m.id = new.mini_tour_id and m.tour_number = p.tour_number
    where p.entry_id = new.entry_id and p.roster_member_id is not distinct from new.roster_member_id
  ) then raise exception 'По этому участнику и туру уже сохранён итог бумажного протокола'; end if;
  return new;
end;
$$;

revoke all on function public.reject_catch_with_tour_total() from public;
create trigger reject_catch_with_tour_total before insert or update on public.catches
for each row execute function public.reject_catch_with_tour_total();

create function public.judge_can_write_detailed_catch(p_entry uuid, p_mini uuid, p_member uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_organizer_or_admin() or exists (
    select 1
    from public.tournament_entries e
    join public.tournaments t on t.id = e.tournament_id
    join public.mini_tours m on m.id = p_mini and m.tournament_id = t.id
    left join public.tournament_roster_members r on r.id = p_member and r.entry_id = e.id and r.role = 'athlete'
    left join public.athlete_draws d on d.tournament_id = t.id and d.roster_member_id = r.id
      and d.tour_number = m.tour_number and d.mini_number = m.mini_number
    join public.tournament_zone_judges j on j.tournament_id = t.id and j.user_id = auth.uid()
    where e.id = p_entry and t.status in ('published', 'live') and j.weighing_completed_at is null
      and (
        (t.format #>> '{participants,catchUnit}' = 'athlete' and r.id is not null)
        or (t.format #>> '{participants,catchUnit}' = 'entry' and p_member is null)
      )
      and case
        when public.tournament_format_without_zones(t.format) then j.zone is null
        when p_member is not null then j.zone::text = d.zone::text
        when e.start_zone is null then false
        when t.format #>> '{structure,zoneRotation}' = 'swap_pairs'
          and m.tour_number <> (t.format #>> '{structure,tours,0,number}')::integer then j.zone <> e.start_zone
        when t.format #>> '{structure,zoneRotation}' = 'cycle' then
          j.zone = case when (
            select (ordinality - 1) % 2 from jsonb_array_elements(t.format #> '{structure,tours}') with ordinality
            where (value->>'number')::integer = m.tour_number
          ) = 1 then case e.start_zone when 'A' then 'B'::public.zone_code else 'A'::public.zone_code end else e.start_zone end
        else j.zone = e.start_zone
      end
  );
$$;

revoke all on function public.judge_can_write_detailed_catch(uuid, uuid, uuid) from public;
grant execute on function public.judge_can_write_detailed_catch(uuid, uuid, uuid) to authenticated;
create policy detailed_catch_scope_insert on public.catches as restrictive for insert to authenticated
  with check (public.judge_can_write_detailed_catch(entry_id, mini_tour_id, roster_member_id));
create policy detailed_catch_scope_update on public.catches as restrictive for update to authenticated
  using (public.judge_can_write_detailed_catch(entry_id, mini_tour_id, roster_member_id))
  with check (public.judge_can_write_detailed_catch(entry_id, mini_tour_id, roster_member_id));
create policy detailed_catch_scope_delete on public.catches as restrictive for delete to authenticated
  using (public.judge_can_write_detailed_catch(entry_id, mini_tour_id, roster_member_id));

create function public.lock_format_with_tour_protocol()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (new.format - 'setup') is distinct from (old.format - 'setup')
    and exists (select 1 from public.tour_protocol_results where tournament_id = old.id)
  then raise exception 'Формат зачёта нельзя изменить после внесения итогов'; end if;
  return new;
end;
$$;

revoke all on function public.lock_format_with_tour_protocol() from public;
create trigger lock_format_with_tour_protocol before update of format on public.tournaments
for each row execute function public.lock_format_with_tour_protocol();
