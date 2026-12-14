begin;
do $$
declare
  organizer_id uuid := gen_random_uuid();
  judge_id uuid := gen_random_uuid();
  outsider_id uuid := gen_random_uuid();
  tournament_id uuid := gen_random_uuid();
  paper_entry uuid := gen_random_uuid();
  detailed_entry uuid := gen_random_uuid();
  segment_id uuid := gen_random_uuid();
  mini_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, email) values
    (organizer_id, organizer_id || '@example.test'),
    (judge_id, judge_id || '@example.test'),
    (outsider_id, outsider_id || '@example.test');
  update public.profiles set role = 'organizer' where id = organizer_id;
  update public.profiles set role = 'judge' where id in (judge_id, outsider_id);
  insert into public.tournaments (id, name, event_date, location, status, format)
  values (tournament_id, 'Проверка протокола', current_date - 1, 'Минск', 'published',
    '{"version":2,"structure":{"tours":[{"number":1,"day":1,"minis":1}],"zones":[],"zoneRotation":"fixed"},"participants":{"catchUnit":"entry"},"catch":{"measure":"weight"},"scoring":{"algorithm":"universal","group":"tour"}}');
  insert into public.tournament_entries (id, tournament_id, team_name_snapshot)
  values (paper_entry, tournament_id, 'Бумага'), (detailed_entry, tournament_id, 'Журнал');
  insert into public.schedule_segments (id, tournament_id, key, title, sort_order, planned_starts_at, planned_ends_at)
  values (segment_id, tournament_id, 'tour1_mt1', 'МТ1', 1, now() - interval '2 hours', now() - interval '1 hour');
  insert into public.mini_tours (id, tournament_id, segment_id, tour_number, mini_number)
  values (mini_id, tournament_id, segment_id, 1, 1);
  insert into public.tournament_zone_judges (tournament_id, user_id, zone) values (tournament_id, judge_id, null);

  perform set_config('request.jwt.claim.sub', outsider_id::text, true);
  begin
    perform public.save_tour_protocol_result(tournament_id, 1, paper_entry, null, 1350, 3);
    raise exception 'Судья без назначения записал итог';
  exception when raise_exception then
    if sqlerrm <> 'Нет назначения или взвешивание закрыто' then raise; end if;
  end;

  perform set_config('request.jwt.claim.sub', judge_id::text, true);
  perform public.save_tour_protocol_result(tournament_id, 1, paper_entry, null, 1350, 3);
  perform public.save_tour_protocol_result(tournament_id, 1, paper_entry, null, 1350, 3);
  perform public.save_tour_protocol_result(tournament_id, 1, paper_entry, null, 0, 0);
  assert (select count(*) = 1 from public.tour_protocol_results p where p.entry_id = paper_entry and p.weight_grams = 0);
  assert (select count(*) = 1 from public.tour_protocol_revisions r
    join public.tour_protocol_results p on p.id = r.result_id where p.entry_id = paper_entry and r.old_weight_grams = 1350);

  begin
    insert into public.catches (entry_id, mini_tour_id, weight_grams) values (paper_entry, mini_id, 250);
    raise exception 'Журнал принял запись поверх протокола';
  exception when raise_exception then
    if sqlerrm <> 'По этому участнику и туру уже сохранён итог бумажного протокола' then raise; end if;
  end;

  insert into public.catches (entry_id, mini_tour_id, weight_grams) values (detailed_entry, mini_id, 250);
  begin
    perform public.save_tour_protocol_result(tournament_id, 1, detailed_entry, null, 250, 1);
    raise exception 'Протокол принял запись поверх журнала';
  exception when raise_exception then
    if sqlerrm <> 'Есть подробные записи по этому участнику и туру' then raise; end if;
  end;

  update public.tournaments t set status = 'finished' where t.id = tournament_id;
  begin
    perform public.save_tour_protocol_result(tournament_id, 1, paper_entry, null, 1500, 3);
    raise exception 'Судья записал итог в архив';
  exception when raise_exception then
    if sqlerrm <> 'Турнир закрыт для судьи' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub', organizer_id::text, true);
  perform public.save_tour_protocol_result(tournament_id, 1, paper_entry, null, 1500, 3);
  assert (select count(*) = 1 from public.tour_protocol_results p where p.entry_id = paper_entry and p.weight_grams = 1500);
end;
$$;
rollback;
