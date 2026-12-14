alter table public.tournament_zone_judges alter column zone drop not null;

create function public.tournament_format_without_zones(p_format jsonb)
returns boolean
language sql immutable
set search_path = ''
as $$
  select coalesce(
    p_format #>> '{scoring,algorithm}' = 'universal'
    and p_format #> '{structure,zones}' = '[]'::jsonb,
    false
  );
$$;

create function public.check_tournament_judge_scope()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  without_zones boolean;
begin
  select public.tournament_format_without_zones(t.format)
    into without_zones
    from public.tournaments t
    where t.id = new.tournament_id
    for share;

  if without_zones is distinct from (new.zone is null) then
    raise exception 'Назначение судьи должно соответствовать настройке зон турнира';
  end if;
  return new;
end;
$$;

create trigger tournament_judge_scope
before insert or update of zone, tournament_id on public.tournament_zone_judges
for each row execute function public.check_tournament_judge_scope();

create function public.check_tournament_zone_mode_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.tournament_format_without_zones(new.format)
    is distinct from public.tournament_format_without_zones(old.format)
    and exists (
      select 1 from public.tournament_zone_judges j where j.tournament_id = old.id
    )
  then
    raise exception 'Перед изменением режима зон снимите назначения судей турнира';
  end if;
  return new;
end;
$$;

create trigger tournament_zone_mode_change
before update of format on public.tournaments
for each row execute function public.check_tournament_zone_mode_change();

create function public.can_write_tournament_catch(p_entry_id uuid, p_mini_tour_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.tournament_entries e
    join public.tournaments t on t.id = e.tournament_id
    where e.id = p_entry_id
      and (
        not public.tournament_format_without_zones(t.format)
        or (
          exists (
            select 1 from public.mini_tours m
            where m.id = p_mini_tour_id and m.tournament_id = t.id
          )
          and (
            public.is_organizer_or_admin()
            or exists (
              select 1 from public.tournament_zone_judges j
              where j.tournament_id = t.id and j.user_id = auth.uid() and j.zone is null
            )
          )
        )
      )
  );
$$;

revoke all on function public.can_write_tournament_catch(uuid, uuid) from public;
grant execute on function public.can_write_tournament_catch(uuid, uuid) to authenticated;

create policy catches_tournament_scope_insert on public.catches
  as restrictive for insert to authenticated
  with check (public.can_write_tournament_catch(entry_id, mini_tour_id));

create policy catches_tournament_scope_update on public.catches
  as restrictive for update to authenticated
  using (public.can_write_tournament_catch(entry_id, mini_tour_id))
  with check (public.can_write_tournament_catch(entry_id, mini_tour_id));

create policy catches_tournament_scope_delete on public.catches
  as restrictive for delete to authenticated
  using (public.can_write_tournament_catch(entry_id, mini_tour_id));

create or replace function public.set_zone_weighing_completed(
  p_tournament_id uuid,
  p_zone public.zone_code,
  p_completed boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  updated int;
begin
  if auth.uid() is null then
    raise exception 'Не авторизован';
  end if;

  if not exists (
    select 1 from public.tournaments t
    where t.id = p_tournament_id
      and public.tournament_format_without_zones(t.format) = (p_zone is null)
  ) then
    raise exception 'Назначение судьи должно соответствовать настройке зон турнира';
  end if;

  if not (
    public.is_organizer_or_admin()
    or exists (
      select 1
      from public.tournament_zone_judges z
      where z.tournament_id = p_tournament_id
        and z.zone is not distinct from p_zone
        and z.user_id = auth.uid()
    )
  ) then
    raise exception 'Нет доступа к взвешиванию этой зоны';
  end if;

  update public.tournament_zone_judges
  set weighing_completed_at = case when p_completed then now() else null end
  where tournament_id = p_tournament_id
    and zone is not distinct from p_zone;

  get diagnostics updated = row_count;
  if updated = 0 then
    raise exception 'На это взвешивание не назначены судьи';
  end if;
end;
$$;
