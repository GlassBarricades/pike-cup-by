-- Poseidon Cup 2026 system format preset (team-only BOOR-style).
insert into public.format_presets (slug, name, description, format, is_system)
values
(
  'poseidon_cup',
  'Poseidon Cup',
  'Командный: 2×1 мини по 2,5 ч, улов на спортсмена, сумма мест, зачёт окунь/щука/судак, жеребьёвка только зон, смена A↔B как БООР.',
  '{
    "version":2,
    "structure":{
      "tours":[{"number":1,"day":1,"minis":1},{"number":2,"day":1,"minis":1}],
      "zones":[{"code":"A","label":"Зона A"},{"code":"B","label":"Зона B"}],
      "zoneRotation":"swap_pairs"
    },
    "participants":{
      "mode":"teams",
      "catchUnit":"athlete",
      "roster":{"minAthletes":2,"maxAthletes":2,"captain":true,"representative":true},
      "juniors":{"mark":false,"separateStandings":false}
    },
    "catch":{
      "measure":"weight",
      "species":{"enabled":true,"list":["Окунь","Щука","Судак"],"counted":[]},
      "bagLimit":null,
      "minFishWeightG":null
    },
    "scoring":{
      "group":"zone_tour",
      "zeroPlace":"group_size_plus_one",
      "tieAverage":true,
      "teamScore":"sum_athlete_places",
      "tiebreakers":[{"kind":"total_weight"},{"kind":"last_tour_weight"}]
    },
    "standings":{"team":true,"individual":false,"juniors":false},
    "draw":{"level":"athlete","method":"slips","zonesOnly":true,"slipPackId":"boor"},
    "setup":{
      "scheduleTemplate":{
        "fishingMinutes":150,
        "moveMinutes":10,
        "dayStartTime":"09:30",
        "extras":[
          {"key":"briefing","title":"Брифинг","afterTour":0,"afterMini":0,"minutes":30},
          {"key":"weighing","title":"Взвешивание","afterTour":2,"afterMini":1,"minutes":40}
        ]
      },
      "mapMode":"geo",
      "rulesTemplate":null,
      "spectatorRulesHint":false
    }
  }'::jsonb,
  true
)
on conflict (slug) do update set
  name = excluded.name,
  description = excluded.description,
  format = excluded.format,
  is_system = true,
  updated_at = now();
