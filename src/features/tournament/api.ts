import { supabase } from '../../lib/supabase'
import {
  fishingKeys,
  getFormat,
  isPikecup,
  parseFormat,
  PIKECUP_FORMAT,
  zoneCodes,
  zoneFor,
  zeroPlacePlusOne,
  type TournamentFormat,
} from './formats'
import { generateScheduleFromFormat, generatedToSeedRows } from './formats/scheduleFromFormat'
import { slipPackForFormat, slipPackIdForFormat, type SlipPackCard } from './slipPacks'
import { FISHING_KEYS, type ScheduleWriteRow } from './scheduleEdit'
import { oppositeZone } from './schedule'
import {
  defaultMapModeForFormat,
  parseMapMode,
  parseVenueMap,
  type VenueMap,
} from './venueMap'
import {
  type ActiveTournamentScope,
  type Athlete,
  type AthleteDraw,
  type CatchRevision,
  type CatchRow,
  type DrawSlip,
  type JudgeCandidate,
  type League,
  type LeagueKind,
  type MiniTour,
  type RosterRole,
  type ScheduleSegment,
  type Team,
  type TeamMembership,
  type TeamNameHistoryRow,
  type Tournament,
  type TournamentEntry,
  type TournamentListFilter,
  type TournamentRosterMember,
  type ZoneCode,
  type ZoneJudgeAssignment,
  type ZoneJudgeRow,
} from './types'

/** Карточка турнира без тяжёлого rules_content (экономия egress для списков и LIVE). */
const TOURNAMENT_CARD_SELECT =
  'id, name, event_date, location, organizers, max_teams, open_slots, prize_slots, org_slots, status, league_id, format, format_preset_id, rules_updated_at, rules_locked_at, schedule_delay_minutes, schedule_paused_at, live_phase_override, zero_place_is_group_size_plus_one, venue_map, map_mode, draw_zones_only'

const LEAGUE_SELECT =
  'id, slug, name, short_name, kind, region_code, description, brand_color, is_active, default_format, default_preset_id, created_at, updated_at'

function asTournamentCard(row: Record<string, unknown> | null): Tournament | null {
  if (!row) return null
  const format = parseFormat(row.format)
  return {
    ...(row as unknown as Tournament),
    format,
    format_preset_id: (row.format_preset_id as string | null) ?? null,
    rules_content: '',
    zero_place_is_group_size_plus_one: zeroPlacePlusOne(format),
    venue_map: parseVenueMap(row.venue_map),
    map_mode: parseMapMode(row.map_mode ?? format.setup.mapMode),
    draw_zones_only: Boolean(row.draw_zones_only ?? format.draw.zonesOnly),
  }
}

function asLeague(row: Record<string, unknown> | null): League | null {
  if (!row) return null
  return {
    ...(row as unknown as League),
    default_format: row.default_format == null ? null : parseFormat(row.default_format),
    default_preset_id: (row.default_preset_id as string | null) ?? null,
  }
}

function applyTournamentFilter(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  query: any,
  filter?: TournamentListFilter,
) {
  if (filter?.festivalsOnly) return query.is('league_id', null)
  if (filter?.leagueId) return query.eq('league_id', filter.leagueId)
  return query
}

export async function fetchLeagues(activeOnly = true): Promise<League[]> {
  let query = supabase.from('leagues').select(LEAGUE_SELECT).order('name')
  if (activeOnly) query = query.eq('is_active', true)
  const { data, error } = await query
  if (error) throw error
  return (data ?? []).map((row) => asLeague(row as Record<string, unknown>)!)
}

export async function fetchLeagueBySlug(slug: string): Promise<League | null> {
  const { data, error } = await supabase
    .from('leagues')
    .select(LEAGUE_SELECT)
    .eq('slug', slug)
    .maybeSingle()
  if (error) throw error
  return asLeague(data as Record<string, unknown> | null)
}

export async function fetchLeagueById(id: string): Promise<League | null> {
  const { data, error } = await supabase
    .from('leagues')
    .select(LEAGUE_SELECT)
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  return asLeague(data as Record<string, unknown> | null)
}

export async function createLeague(input: {
  slug: string
  name: string
  shortName: string
  kind: LeagueKind
  regionCode?: string | null
  description?: string
  brandColor?: string | null
}): Promise<League> {
  const { data, error } = await supabase
    .from('leagues')
    .insert({
      slug: input.slug.trim().toLowerCase(),
      name: input.name.trim(),
      short_name: input.shortName.trim(),
      kind: input.kind,
      region_code: input.regionCode?.trim() || null,
      description: input.description?.trim() ?? '',
      brand_color: input.brandColor?.trim() || null,
    })
    .select(LEAGUE_SELECT)
    .single()
  if (error) throw error
  return data as League
}

export async function updateLeague(
  leagueId: string,
  patch: Partial<
    Pick<
      League,
      | 'name'
      | 'short_name'
      | 'kind'
      | 'region_code'
      | 'description'
      | 'brand_color'
      | 'is_active'
      | 'default_preset_id'
      | 'default_format'
    >
  >,
): Promise<void> {
  const { error } = await supabase.from('leagues').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', leagueId)
  if (error) throw error
}

export async function fetchTournaments(filter?: TournamentListFilter): Promise<Tournament[]> {
  let query = supabase.from('tournaments').select(TOURNAMENT_CARD_SELECT).order('event_date', { ascending: false })
  query = applyTournamentFilter(query, filter)
  const { data, error } = await query
  if (error) throw error
  return (data ?? []).map((row) => asTournamentCard(row as Record<string, unknown>)!)
}

export async function fetchTournamentById(id: string): Promise<Tournament | null> {
  const { data, error } = await supabase
    .from('tournaments')
    .select(TOURNAMENT_CARD_SELECT)
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  return asTournamentCard(data as Record<string, unknown> | null)
}

export async function fetchTournamentRulesContent(id: string): Promise<string> {
  const { data, error } = await supabase
    .from('tournaments')
    .select('rules_content')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  return (data?.rules_content as string | undefined) ?? ''
}

/** Текущий: live → published (свежий) → любой последний по дате */
export async function fetchActiveTournament(
  scope: ActiveTournamentScope = { kind: 'any' },
): Promise<Tournament | null> {
  const scoped = (status?: Tournament['status']) => {
    let query = supabase.from('tournaments').select(TOURNAMENT_CARD_SELECT)
    if (status) query = query.eq('status', status)
    if (scope.kind === 'league') query = query.eq('league_id', scope.leagueId)
    if (scope.kind === 'festivals') query = query.is('league_id', null)
    return query.order('event_date', { ascending: false }).limit(1)
  }

  const { data: liveRows, error: liveError } = await scoped('live')
  if (liveError) throw liveError
  const live = asTournamentCard((liveRows?.[0] as Record<string, unknown> | undefined) ?? null)
  if (live) return live

  const { data: publishedRows, error: publishedError } = await scoped('published')
  if (publishedError) throw publishedError
  const published = asTournamentCard((publishedRows?.[0] as Record<string, unknown> | undefined) ?? null)
  if (published) return published

  const { data: anyRows, error: anyError } = await scoped()
  if (anyError) throw anyError
  return asTournamentCard((anyRows?.[0] as Record<string, unknown> | undefined) ?? null)
}

const DEFAULT_RULES_STUB = `# Регламент

Добавьте текст регламента для этого турнира в кабинете организатора.
`

type ScheduleSeedRow = {
  key: string
  title: string
  sort_order: number
  startHour: number
  startMin: number
  endHour: number
  endMin: number
  /** Ловля: создаёт mini_tours. Переход мини-тур не создаёт. */
  tour?: number
  mini?: number
  windowKind?: 'fishing' | 'move'
  moveTour?: number
  moveMini?: number
  /** 0 = eventDate, 1 = next calendar day, … (multi-day formats) */
  dayOffset?: number
}

const DEFAULT_DAY_SCHEDULE: ScheduleSeedRow[] = [
  { key: 'registration', title: 'Регистрация, жеребьёвка', sort_order: 10, startHour: 6, startMin: 0, endHour: 7, endMin: 30 },
  { key: 'briefing', title: 'Построение, выступление оргкомитета', sort_order: 20, startHour: 7, startMin: 40, endHour: 8, endMin: 10 },
  { key: 'to_zones', title: 'Расход по зонам', sort_order: 30, startHour: 8, startMin: 10, endHour: 8, endMin: 30, windowKind: 'move', moveTour: 1, moveMini: 1 },
  { key: 'to_first', title: 'Выход на первый сектор', sort_order: 35, startHour: 8, startMin: 30, endHour: 9, endMin: 0, windowKind: 'move', moveTour: 1, moveMini: 1 },
  { key: 'tour1_mt1', title: 'I тур · мини-тур 1', sort_order: 40, startHour: 9, startMin: 0, endHour: 9, endMin: 30, tour: 1, mini: 1, windowKind: 'fishing' },
  { key: 'move_t1_mt2', title: 'Переход на мини-тур 2', sort_order: 45, startHour: 9, startMin: 30, endHour: 9, endMin: 40, windowKind: 'move', moveTour: 1, moveMini: 2 },
  { key: 'tour1_mt2', title: 'I тур · мини-тур 2', sort_order: 50, startHour: 9, startMin: 40, endHour: 10, endMin: 10, tour: 1, mini: 2, windowKind: 'fishing' },
  { key: 'move_t1_mt3', title: 'Переход на мини-тур 3', sort_order: 55, startHour: 10, startMin: 10, endHour: 10, endMin: 20, windowKind: 'move', moveTour: 1, moveMini: 3 },
  { key: 'tour1_mt3', title: 'I тур · мини-тур 3', sort_order: 60, startHour: 10, startMin: 20, endHour: 10, endMin: 50, tour: 1, mini: 3, windowKind: 'fishing' },
  { key: 'move_t1_mt4', title: 'Переход на мини-тур 4', sort_order: 65, startHour: 10, startMin: 50, endHour: 11, endMin: 0, windowKind: 'move', moveTour: 1, moveMini: 4 },
  { key: 'tour1_mt4', title: 'I тур · мини-тур 4', sort_order: 70, startHour: 11, startMin: 0, endHour: 11, endMin: 30, tour: 1, mini: 4, windowKind: 'fishing' },
  { key: 'move_t1_mt5', title: 'Переход на мини-тур 5', sort_order: 75, startHour: 11, startMin: 30, endHour: 11, endMin: 40, windowKind: 'move', moveTour: 1, moveMini: 5 },
  { key: 'tour1_mt5', title: 'I тур · мини-тур 5', sort_order: 80, startHour: 11, startMin: 40, endHour: 12, endMin: 10, tour: 1, mini: 5, windowKind: 'fishing' },
  { key: 'break', title: 'Перерыв', sort_order: 90, startHour: 12, startMin: 10, endHour: 13, endMin: 30, windowKind: 'move', moveTour: 2, moveMini: 1 },
  { key: 'tour2_mt1', title: 'II тур · мини-тур 1', sort_order: 100, startHour: 13, startMin: 30, endHour: 14, endMin: 0, tour: 2, mini: 1, windowKind: 'fishing' },
  { key: 'move_t2_mt2', title: 'Переход на мини-тур 2', sort_order: 105, startHour: 14, startMin: 0, endHour: 14, endMin: 10, windowKind: 'move', moveTour: 2, moveMini: 2 },
  { key: 'tour2_mt2', title: 'II тур · мини-тур 2', sort_order: 110, startHour: 14, startMin: 10, endHour: 14, endMin: 40, tour: 2, mini: 2, windowKind: 'fishing' },
  { key: 'move_t2_mt3', title: 'Переход на мини-тур 3', sort_order: 115, startHour: 14, startMin: 40, endHour: 14, endMin: 50, windowKind: 'move', moveTour: 2, moveMini: 3 },
  { key: 'tour2_mt3', title: 'II тур · мини-тур 3', sort_order: 120, startHour: 14, startMin: 50, endHour: 15, endMin: 20, tour: 2, mini: 3, windowKind: 'fishing' },
  { key: 'move_t2_mt4', title: 'Переход на мини-тур 4', sort_order: 125, startHour: 15, startMin: 20, endHour: 15, endMin: 30, windowKind: 'move', moveTour: 2, moveMini: 4 },
  { key: 'tour2_mt4', title: 'II тур · мини-тур 4', sort_order: 130, startHour: 15, startMin: 30, endHour: 16, endMin: 0, tour: 2, mini: 4, windowKind: 'fishing' },
  { key: 'move_t2_mt5', title: 'Переход на мини-тур 5', sort_order: 135, startHour: 16, startMin: 0, endHour: 16, endMin: 10, windowKind: 'move', moveTour: 2, moveMini: 5 },
  { key: 'tour2_mt5', title: 'II тур · мини-тур 5', sort_order: 140, startHour: 16, startMin: 10, endHour: 16, endMin: 40, tour: 2, mini: 5, windowKind: 'fishing' },
  { key: 'scoring', title: 'Подсчёт результатов', sort_order: 150, startHour: 16, startMin: 40, endHour: 17, endMin: 20 },
  { key: 'awards', title: 'Награждение победителей', sort_order: 160, startHour: 17, startMin: 20, endHour: 18, endMin: 0 },
]

/** Шаблон «Западный Кордон» / БООР: 2 тура × 3 мини-тура. */
const BOOR_DAY_SCHEDULE: ScheduleSeedRow[] = [
  { key: 'arrival', title: 'Заезд и сборы участников', sort_order: 10, startHour: 6, startMin: 0, endHour: 7, endMin: 0 },
  { key: 'draw', title: 'Жеребьёвка', sort_order: 20, startHour: 7, startMin: 0, endHour: 8, endMin: 0 },
  { key: 'opening', title: 'Построение и открытие', sort_order: 30, startHour: 8, startMin: 0, endHour: 8, endMin: 30 },
  { key: 'to_t1_mt1', title: 'Выход на 1 этап 1 тура', sort_order: 35, startHour: 8, startMin: 30, endHour: 9, endMin: 0, windowKind: 'move', moveTour: 1, moveMini: 1 },
  { key: 'tour1_mt1', title: 'I тур · этап 1', sort_order: 40, startHour: 9, startMin: 0, endHour: 10, endMin: 0, tour: 1, mini: 1, windowKind: 'fishing' },
  { key: 'move_t1_mt2', title: 'Переход на этап 2', sort_order: 45, startHour: 10, startMin: 0, endHour: 10, endMin: 10, windowKind: 'move', moveTour: 1, moveMini: 2 },
  { key: 'tour1_mt2', title: 'I тур · этап 2', sort_order: 50, startHour: 10, startMin: 10, endHour: 11, endMin: 10, tour: 1, mini: 2, windowKind: 'fishing' },
  { key: 'move_t1_mt3', title: 'Переход на этап 3', sort_order: 55, startHour: 11, startMin: 10, endHour: 11, endMin: 20, windowKind: 'move', moveTour: 1, moveMini: 3 },
  { key: 'tour1_mt3', title: 'I тур · этап 3', sort_order: 60, startHour: 11, startMin: 20, endHour: 12, endMin: 20, tour: 1, mini: 3, windowKind: 'fishing' },
  { key: 'break', title: 'Отдых, обед', sort_order: 70, startHour: 12, startMin: 30, endHour: 13, endMin: 30, windowKind: 'move', moveTour: 2, moveMini: 1 },
  { key: 'to_t2_mt1', title: 'Выход на 1 этап 2 тура', sort_order: 75, startHour: 13, startMin: 30, endHour: 14, endMin: 0, windowKind: 'move', moveTour: 2, moveMini: 1 },
  { key: 'tour2_mt1', title: 'II тур · этап 1', sort_order: 80, startHour: 14, startMin: 0, endHour: 15, endMin: 10, tour: 2, mini: 1, windowKind: 'fishing' },
  { key: 'move_t2_mt2', title: 'Переход на этап 2', sort_order: 85, startHour: 15, startMin: 10, endHour: 15, endMin: 20, windowKind: 'move', moveTour: 2, moveMini: 2 },
  { key: 'tour2_mt2', title: 'II тур · этап 2', sort_order: 90, startHour: 15, startMin: 20, endHour: 16, endMin: 20, tour: 2, mini: 2, windowKind: 'fishing' },
  { key: 'move_t2_mt3', title: 'Переход на этап 3', sort_order: 95, startHour: 16, startMin: 20, endHour: 17, endMin: 30, windowKind: 'move', moveTour: 2, moveMini: 3 },
  { key: 'tour2_mt3', title: 'II тур · этап 3', sort_order: 100, startHour: 17, startMin: 30, endHour: 18, endMin: 30, tour: 2, mini: 3, windowKind: 'fishing' },
  { key: 'awards', title: 'Построение, награждение, закрытие', sort_order: 110, startHour: 19, startMin: 30, endHour: 20, endMin: 30 },
]

/** Poseidon Cup: 2 tours × 1 mini @ 150 min, zones only, 90 min break. */
const POSEIDON_DAY_SCHEDULE: ScheduleSeedRow[] = [
  { key: 'registration', title: 'Регистрация, жеребьёвка', sort_order: 10, startHour: 7, startMin: 30, endHour: 8, endMin: 50 },
  { key: 'opening', title: 'Построение, выступление оргкомитета', sort_order: 20, startHour: 8, startMin: 50, endHour: 9, endMin: 10 },
  { key: 'to_t1', title: 'Выход на I тур', sort_order: 30, startHour: 9, startMin: 10, endHour: 9, endMin: 30, windowKind: 'move', moveTour: 1, moveMini: 1 },
  { key: 'tour1_mt1', title: 'I тур', sort_order: 40, startHour: 9, startMin: 30, endHour: 12, endMin: 0, tour: 1, mini: 1, windowKind: 'fishing' },
  { key: 'break', title: 'Перерыв', sort_order: 50, startHour: 12, startMin: 0, endHour: 13, endMin: 30, windowKind: 'move', moveTour: 2, moveMini: 1 },
  { key: 'tour2_mt1', title: 'II тур', sort_order: 60, startHour: 13, startMin: 30, endHour: 16, endMin: 0, tour: 2, mini: 1, windowKind: 'fishing' },
  { key: 'scoring', title: 'Подсчёт результатов', sort_order: 70, startHour: 16, startMin: 0, endHour: 16, endMin: 30 },
  { key: 'awards', title: 'Награждение победителей', sort_order: 80, startHour: 16, startMin: 30, endHour: 17, endMin: 0 },
]

function isPoseidonScheduleFormat(format: TournamentFormat): boolean {
  return (
    !isPikecup(format) &&
    format.structure.tours.length === 2 &&
    format.structure.tours.every((t) => t.minis === 1) &&
    format.setup.scheduleTemplate.fishingMinutes === 150
  )
}

function minskIso(eventDate: string, hour: number, minute: number): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${eventDate}T${pad(hour)}:${pad(minute)}:00+03:00`
}

function minskClock(iso: string): { hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Minsk',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso))
  const pick = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value ?? '0')
  const hour = pick('hour')
  return { hour: hour === 24 ? 0 : hour, minute: pick('minute') }
}

function scheduleTemplateForFormat(format: TournamentFormat): ScheduleSeedRow[] {
  // Prefer exact historical templates for system presets (timing fidelity).
  if (isPikecup(format) && format.structure.tours.every((t) => t.minis === 5) && format.structure.tours.length === 2) {
    return DEFAULT_DAY_SCHEDULE
  }
  if (isPoseidonScheduleFormat(format)) {
    return POSEIDON_DAY_SCHEDULE
  }
  if (
    !isPikecup(format) &&
    format.structure.tours.length === 2 &&
    format.structure.tours.every((t) => t.minis === 3)
  ) {
    return BOOR_DAY_SCHEDULE
  }
  // Universal generator for custom / multi-day formats
  const generated = generateScheduleFromFormat(format)
  return generatedToSeedRows(generated, '1970-01-01').map((row, index) => {
    const day = generated[index]?.day ?? 1
    return {
      key: row.key,
      title: row.title,
      sort_order: row.sort_order,
      startHour: row.startHour,
      startMin: row.startMin,
      endHour: row.endHour,
      endMin: row.endMin,
      tour: row.tour,
      mini: row.mini,
      windowKind: row.windowKind,
      moveTour: row.moveTour,
      moveMini: row.moveMini,
      dayOffset: day - 1,
    }
  })
}

function addCalendarDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export async function seedScheduleFromFormat(
  tournamentId: string,
  eventDate: string,
  format: TournamentFormat,
  template?: ScheduleSeedRow[],
): Promise<void> {
  const rows = template ?? scheduleTemplateForFormat(format)
  const expectedKeys = new Set(fishingKeys(format))
  const fishingInTemplate = rows.filter((r) => r.tour && r.mini)
  for (const row of fishingInTemplate) {
    const key = `tour${row.tour}_mt${row.mini}`
    if (!expectedKeys.has(key) && row.key !== key) {
      // allow custom titles as long as tour/mini match format
    }
  }

  const segmentRows = rows.map((row) => {
    const date = addCalendarDays(eventDate, row.dayOffset ?? 0)
    return {
      tournament_id: tournamentId,
      key: row.key,
      title: row.title,
      sort_order: row.sort_order,
      planned_starts_at: minskIso(date, row.startHour, row.startMin),
      planned_ends_at: minskIso(date, row.endHour, row.endMin),
      window_kind: row.windowKind ?? null,
      move_tour: row.moveTour ?? null,
      move_mini: row.moveMini ?? null,
    }
  })

  const { data: segments, error: segError } = await supabase
    .from('schedule_segments')
    .insert(segmentRows)
    .select('id, key')
  if (segError) throw segError

  const byKey = new Map((segments ?? []).map((s) => [s.key as string, s.id as string]))
  const miniRows = rows
    .filter((r) => r.tour && r.mini)
    .map((r) => ({
      tournament_id: tournamentId,
      segment_id: byKey.get(r.key)!,
      tour_number: r.tour!,
      mini_number: r.mini!,
    }))

  const { error: miniError } = await supabase.from('mini_tours').insert(miniRows)
  if (miniError) throw miniError
}

/** @deprecated используйте seedScheduleFromFormat */
export async function seedDefaultSchedule(tournamentId: string, eventDate: string): Promise<void> {
  await seedScheduleFromFormat(tournamentId, eventDate, PIKECUP_FORMAT)
}

/**
 * Wipe schedule + mini-tours and seed again from the current format.
 * Blocked when the tournament already has catches.
 */
export async function replaceScheduleFromFormat(
  tournamentId: string,
  eventDate: string,
  format: TournamentFormat,
): Promise<void> {
  const { count, error: catchError } = await supabase
    .from('catches')
    .select('id', { count: 'exact', head: true })
    .eq('tournament_id', tournamentId)
  if (catchError) throw catchError
  if ((count ?? 0) > 0) {
    throw new Error('Нельзя пересоздать расписание: уже есть уловы')
  }

  const { error: miniError } = await supabase.from('mini_tours').delete().eq('tournament_id', tournamentId)
  if (miniError) throw miniError

  const { error: segError } = await supabase.from('schedule_segments').delete().eq('tournament_id', tournamentId)
  if (segError) throw segError

  const { error: opsError } = await supabase
    .from('tournaments')
    .update({
      schedule_delay_minutes: 0,
      schedule_paused_at: null,
      live_phase_override: null,
    })
    .eq('id', tournamentId)
  if (opsError) throw opsError

  await seedScheduleFromFormat(tournamentId, eventDate, format)
}

export async function createTournament(input: {
  name: string
  eventDate: string
  location: string
  status: Tournament['status']
  /** null = фестиваль вне лиги */
  leagueId?: string | null
  format?: TournamentFormat
  formatPresetId?: string | null
  organizers?: string[]
  rulesContent?: string
  withDefaultSchedule?: boolean
  zeroPlaceIsGroupSizePlusOne?: boolean
}): Promise<Tournament> {
  const format = input.format ?? PIKECUP_FORMAT
  const zeroPlusOne =
    input.zeroPlaceIsGroupSizePlusOne ?? zeroPlacePlusOne(format)
  const formatPayload: TournamentFormat = {
    ...format,
    scoring: {
      ...format.scoring,
      zeroPlace: zeroPlusOne ? 'group_size_plus_one' : 'group_size',
    },
  }

  const { data, error } = await supabase
    .from('tournaments')
    .insert({
      name: input.name.trim(),
      event_date: input.eventDate,
      location: input.location.trim(),
      status: input.status,
      league_id: input.leagueId === undefined ? null : input.leagueId,
      format: formatPayload,
      format_preset_id: input.formatPresetId ?? null,
      organizers: input.organizers ?? [],
      rules_content: input.rulesContent?.trim() || DEFAULT_RULES_STUB,
      zero_place_is_group_size_plus_one: zeroPlusOne,
      map_mode: defaultMapModeForFormat(formatPayload),
      draw_zones_only: formatPayload.draw.zonesOnly,
    })
    .select(TOURNAMENT_CARD_SELECT)
    .single()
  if (error) throw error

  const tournament = asTournamentCard(data as Record<string, unknown>)!
  if (input.withDefaultSchedule !== false) {
    await seedScheduleFromFormat(tournament.id, input.eventDate, formatPayload)
  }
  await seedDrawSlipsForTournament(tournament.id, formatPayload)
  return tournament
}

export async function updateTournamentFormat(
  tournamentId: string,
  format: TournamentFormat,
  options?: { formatPresetId?: string | null },
): Promise<void> {
  const payload: Record<string, unknown> = {
    format,
    zero_place_is_group_size_plus_one: zeroPlacePlusOne(format),
    draw_zones_only: format.draw.zonesOnly,
    map_mode: format.setup.mapMode,
    updated_at: new Date().toISOString(),
  }
  if (options && 'formatPresetId' in options) {
    payload.format_preset_id = options.formatPresetId ?? null
  }
  const { error } = await supabase.from('tournaments').update(payload).eq('id', tournamentId)
  if (error) throw error
}

export async function fetchSegments(tournamentId: string): Promise<ScheduleSegment[]> {
  const { data, error } = await supabase
    .from('schedule_segments')
    .select('*')
    .eq('tournament_id', tournamentId)
    .order('sort_order')
  if (error) throw error
  return (data ?? []) as ScheduleSegment[]
}

export async function fetchSegmentsForTournaments(tournamentIds: string[]): Promise<ScheduleSegment[]> {
  if (tournamentIds.length === 0) return []
  const { data, error } = await supabase
    .from('schedule_segments')
    .select('*')
    .in('tournament_id', tournamentIds)
    .order('sort_order')
  if (error) throw error
  return (data ?? []) as ScheduleSegment[]
}

export async function fetchMiniTours(tournamentId: string): Promise<MiniTour[]> {
  const { data, error } = await supabase
    .from('mini_tours')
    .select('*')
    .eq('tournament_id', tournamentId)
    .order('tour_number')
    .order('mini_number')
  if (error) throw error
  return (data ?? []) as MiniTour[]
}

const ENTRY_SELECT =
  '*, team:teams(*), roster:tournament_roster_members(*, draw_slip:draw_slips(*, sectors:draw_slip_sectors(*))), draw_slip:draw_slips(*, sectors:draw_slip_sectors(*))'

/** Достаточно для computeStandings / season digest — без бумажек и секторов. */
const ENTRY_STANDINGS_SELECT =
  'id, tournament_id, team_id, team_name_snapshot, quota, status, contact_phone, start_zone, draw_slip_id, roster_locked_at, team:teams(id, name), roster:tournament_roster_members(*)'

export async function fetchEntries(tournamentId: string): Promise<TournamentEntry[]> {
  const { data, error } = await supabase
    .from('tournament_entries')
    .select(ENTRY_SELECT)
    .eq('tournament_id', tournamentId)
    .order('created_at')
  if (error) throw error
  return (data ?? []) as TournamentEntry[]
}

export async function fetchEntriesForStandings(tournamentId: string): Promise<TournamentEntry[]> {
  const { data, error } = await supabase
    .from('tournament_entries')
    .select(ENTRY_STANDINGS_SELECT)
    .eq('tournament_id', tournamentId)
    .order('created_at')
  if (error) throw error
  // PostgREST types team:teams(...) as an array; runtime is a single object (or null).
  return (data ?? []) as unknown as TournamentEntry[]
}

export async function fetchCatches(tournamentId: string): Promise<CatchRow[]> {
  const { data, error } = await supabase
    .from('catches')
    .select('*')
    .eq('tournament_id', tournamentId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as CatchRow[]
}

export async function fetchTeams(): Promise<Team[]> {
  const { data, error } = await supabase.from('teams').select('*').order('name')
  if (error) throw error
  return (data ?? []) as Team[]
}

export async function fetchTeamById(teamId: string): Promise<Team | null> {
  const { data, error } = await supabase.from('teams').select('*').eq('id', teamId).maybeSingle()
  if (error) throw error
  return data as Team | null
}

export async function fetchAthleteById(athleteId: string): Promise<Athlete | null> {
  const { data, error } = await supabase
    .from('athletes')
    .select('*')
    .eq('id', athleteId)
    .maybeSingle()
  if (error) throw error
  return data as Athlete | null
}

export type MembershipHistoryRow = {
  id: string
  team_id: string
  athlete_id: string
  started_at: string
  ended_at: string | null
  team?: Team | null
  athlete?: Athlete | null
}

export async function fetchAthleteMembershipHistory(
  athleteId: string,
): Promise<MembershipHistoryRow[]> {
  const { data, error } = await supabase
    .from('team_memberships')
    .select('*, team:teams(*)')
    .eq('athlete_id', athleteId)
    .order('started_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as MembershipHistoryRow[]
}

export async function fetchTeamMembershipHistory(teamId: string): Promise<MembershipHistoryRow[]> {
  const { data, error } = await supabase
    .from('team_memberships')
    .select('*, athlete:athletes(*)')
    .eq('team_id', teamId)
    .order('started_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as MembershipHistoryRow[]
}

export type TeamTournamentAppearance = {
  entry: TournamentEntry
  tournament: Tournament | null
}

export async function fetchTeamTournamentAppearances(
  teamId: string,
): Promise<TeamTournamentAppearance[]> {
  const { data, error } = await supabase
    .from('tournament_entries')
    .select(`${ENTRY_SELECT}, tournament:tournaments(*)`)
    .eq('team_id', teamId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return ((data ?? []) as Array<TournamentEntry & { tournament?: Tournament | null }>).map(
    (row) => ({
      entry: row,
      tournament: row.tournament ?? null,
    }),
  )
}

export async function fetchAthleteTournamentAppearances(athleteId: string): Promise<
  Array<{
    tournament: Tournament | null
    teamName: string
    fullNameSnapshot: string
    entryId: string
  }>
> {
  const { data, error } = await supabase
    .from('tournament_roster_members')
    .select(
      'full_name_snapshot, entry_id, entry:tournament_entries(id, team_name_snapshot, team:teams(name), tournament:tournaments(*))',
    )
    .eq('athlete_id', athleteId)
  if (error) throw error

  type Row = {
    full_name_snapshot: string
    entry_id: string
    entry: {
      id: string
      team_name_snapshot: string
      team: { name: string } | null
      tournament: Tournament | null
    } | null
  }

  return ((data ?? []) as unknown as Row[]).map((row) => {
    const snap = row.entry?.team_name_snapshot?.trim()
    const live = row.entry?.team?.name?.trim()
    return {
      tournament: row.entry?.tournament ?? null,
      teamName: snap || live || 'Команда',
      fullNameSnapshot: row.full_name_snapshot,
      entryId: row.entry_id,
    }
  })
}

export async function fetchTeamNameHistory(teamId: string): Promise<TeamNameHistoryRow[]> {
  const { data, error } = await supabase
    .from('team_name_history')
    .select('*')
    .eq('team_id', teamId)
    .order('started_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as TeamNameHistoryRow[]
}

export async function fetchAthletes(): Promise<Athlete[]> {
  const { data, error } = await supabase.from('athletes').select('*').order('full_name')
  if (error) throw error
  return (data ?? []) as Athlete[]
}

export type AthleteWithTeam = Athlete & {
  current_team_id: string | null
  current_team_name: string | null
}

export async function fetchAthletesWithTeams(): Promise<AthleteWithTeam[]> {
  const [{ data: athletes, error: aErr }, { data: memberships, error: mErr }] = await Promise.all([
    supabase.from('athletes').select('*').order('full_name'),
    supabase
      .from('team_memberships')
      .select('athlete_id, team_id, team:teams(id, name)')
      .is('ended_at', null),
  ])
  if (aErr) throw aErr
  if (mErr) throw mErr

  const byAthlete = new Map<string, { team_id: string; team_name: string }>()
  for (const m of memberships ?? []) {
    const team = m.team as unknown as { id: string; name: string } | null
    byAthlete.set(m.athlete_id as string, {
      team_id: m.team_id as string,
      team_name: team?.name ?? 'Команда',
    })
  }

  return ((athletes ?? []) as Athlete[]).map((a) => ({
    ...a,
    current_team_id: byAthlete.get(a.id)?.team_id ?? null,
    current_team_name: byAthlete.get(a.id)?.team_name ?? null,
  }))
}

export async function createAthlete(input: {
  fullName: string
  phone?: string
  isJunior?: boolean
}): Promise<Athlete> {
  const { data, error } = await supabase
    .from('athletes')
    .insert({
      full_name: input.fullName.trim(),
      phone: input.phone?.trim() || null,
      is_junior: Boolean(input.isJunior),
    })
    .select('*')
    .single()
  if (error) throw error
  return data as Athlete
}

export async function updateAthlete(
  athleteId: string,
  input: { fullName: string; phone?: string; isJunior?: boolean },
): Promise<void> {
  const { error } = await supabase
    .from('athletes')
    .update({
      full_name: input.fullName.trim(),
      phone: input.phone?.trim() || null,
      is_junior: Boolean(input.isJunior),
      updated_at: new Date().toISOString(),
    })
    .eq('id', athleteId)
  if (error) throw error
}

export async function deleteAthlete(athleteId: string): Promise<void> {
  const { error } = await supabase.from('athletes').delete().eq('id', athleteId)
  if (error) throw error
}

export async function createTeam(name: string): Promise<Team> {
  const trimmed = name.trim()
  const { data, error } = await supabase
    .from('teams')
    .insert({ name: trimmed })
    .select('*')
    .single()
  if (error) throw error

  const team = data as Team
  const { error: historyError } = await supabase.from('team_name_history').insert({
    team_id: team.id,
    name: trimmed,
  })
  if (historyError) throw historyError

  return team
}

export async function deleteTeam(teamId: string): Promise<void> {
  const { error } = await supabase.from('teams').delete().eq('id', teamId)
  if (error) {
    if (error.code === '23503') {
      throw new Error(
        'Нельзя удалить команду: она ещё связана с заявками турнира. Примените миграцию 005 или снимите заявки.',
      )
    }
    throw error
  }
}

export async function renameTeam(teamId: string, name: string): Promise<void> {
  const trimmed = name.trim()
  if (!trimmed) throw new Error('Название не может быть пустым')

  const { data: current, error: currentError } = await supabase
    .from('teams')
    .select('name')
    .eq('id', teamId)
    .single()
  if (currentError) throw currentError
  if ((current as Team).name === trimmed) return

  const now = new Date().toISOString()

  const { error: closeError } = await supabase
    .from('team_name_history')
    .update({ ended_at: now })
    .eq('team_id', teamId)
    .is('ended_at', null)
  if (closeError) throw closeError

  const { error: insertError } = await supabase.from('team_name_history').insert({
    team_id: teamId,
    name: trimmed,
    started_at: now,
  })
  if (insertError) throw insertError

  const { error } = await supabase
    .from('teams')
    .update({ name: trimmed, updated_at: now })
    .eq('id', teamId)
  if (error) throw error
}

export async function fetchActiveMemberships(teamId: string): Promise<TeamMembership[]> {
  const { data, error } = await supabase
    .from('team_memberships')
    .select('*, athlete:athletes(*)')
    .eq('team_id', teamId)
    .is('ended_at', null)
  if (error) throw error
  return (data ?? []) as TeamMembership[]
}

/** Назначить текущий состав команды (1–N рыбаков). */
export async function setTeamMembers(teamId: string, athleteIds: string[]): Promise<void> {
  const unique = [...new Set(athleteIds.filter(Boolean))]
  if (unique.length === 0) throw new Error('Выберите хотя бы одного рыбака')
  if (unique.length !== athleteIds.length) throw new Error('Рыбаки в составе не должны повторяться')

  const now = new Date().toISOString()

  const { error: endTeamError } = await supabase
    .from('team_memberships')
    .update({ ended_at: now })
    .eq('team_id', teamId)
    .is('ended_at', null)
  if (endTeamError) throw endTeamError

  const { error: endAthletesError } = await supabase
    .from('team_memberships')
    .update({ ended_at: now })
    .in('athlete_id', unique)
    .is('ended_at', null)
  if (endAthletesError) throw endAthletesError

  const { error: insertError } = await supabase.from('team_memberships').insert(
    unique.map((athlete_id) => ({ team_id: teamId, athlete_id })),
  )
  if (insertError) throw insertError
}

export async function clearTeamMembers(teamId: string): Promise<void> {
  const { error } = await supabase
    .from('team_memberships')
    .update({ ended_at: new Date().toISOString() })
    .eq('team_id', teamId)
    .is('ended_at', null)
  if (error) throw error
}

export async function createEntryFromTeam(input: {
  tournamentId: string
  teamId: string
  quota: TournamentEntry['quota']
  contactPhone?: string
  startZone?: ZoneCode | null
  /** Если не передан — берём из карточки турнира */
  format?: TournamentFormat
  /** Доп. роли только по ФИО (капитан / представитель) */
  extraRoster?: { fullName: string; role: Exclude<RosterRole, 'athlete'> }[]
}): Promise<TournamentEntry> {
  const tournament = await fetchTournamentById(input.tournamentId)
  const format = input.format ?? (tournament ? getFormat(tournament) : PIKECUP_FORMAT)
  const memberships = await fetchActiveMemberships(input.teamId)
  const roster = format.participants.roster
  if (memberships.length < roster.minAthletes || memberships.length > roster.maxAthletes) {
    throw new Error(
      `У команды должно быть от ${roster.minAthletes} до ${roster.maxAthletes} спортсменов в текущем составе`,
    )
  }

  const team = await fetchTeamById(input.teamId)
  if (!team) throw new Error('Команда не найдена')

  const { data: entry, error } = await supabase
    .from('tournament_entries')
    .insert({
      tournament_id: input.tournamentId,
      team_id: input.teamId,
      team_name_snapshot: team.name,
      quota: input.quota,
      contact_phone: input.contactPhone?.trim() || null,
      start_zone: input.startZone ?? null,
      status: 'confirmed',
    })
    .select('*')
    .single()
  if (error) throw error

  const athletes = memberships.map((m, index) => ({
    entry_id: (entry as TournamentEntry).id,
    athlete_id: m.athlete_id,
    full_name_snapshot: m.athlete?.full_name ?? 'Без имени',
    slot: index + 1,
    role: 'athlete' as const,
    is_junior: Boolean(m.athlete?.is_junior),
  }))
  let nextSlot = athletes.length + 1
  const extras = (input.extraRoster ?? [])
    .filter((row) => row.fullName.trim())
    .map((row) => {
      const item = {
        entry_id: (entry as TournamentEntry).id,
        athlete_id: null as string | null,
        full_name_snapshot: row.fullName.trim(),
        slot: nextSlot,
        role: row.role,
        is_junior: false,
      }
      nextSlot += 1
      return item
    })
  const { error: rosterError } = await supabase
    .from('tournament_roster_members')
    .insert([...athletes, ...extras])
  if (rosterError) throw rosterError

  return entry as TournamentEntry
}

/**
 * Участник без команды — только личный зачёт.
 * team_id = null, в составе один спортсмен.
 */
export async function createSoloEntry(input: {
  tournamentId: string
  fullName: string
  athleteId?: string | null
  isJunior?: boolean
  quota?: TournamentEntry['quota']
  contactPhone?: string
}): Promise<TournamentEntry> {
  const fullName = input.fullName.trim()
  if (!fullName) throw new Error('Укажите ФИО спортсмена')

  let isJunior = Boolean(input.isJunior)
  if (input.athleteId) {
    const { data: athlete } = await supabase
      .from('athletes')
      .select('is_junior')
      .eq('id', input.athleteId)
      .maybeSingle()
    if (athlete) isJunior = Boolean(athlete.is_junior)
  }

  const { data: entry, error } = await supabase
    .from('tournament_entries')
    .insert({
      tournament_id: input.tournamentId,
      team_id: null,
      team_name_snapshot: fullName,
      quota: input.quota ?? 'open',
      contact_phone: input.contactPhone?.trim() || null,
      start_zone: null,
      status: 'confirmed',
    })
    .select('*')
    .single()
  if (error) throw error

  const { error: rosterError } = await supabase.from('tournament_roster_members').insert({
    entry_id: (entry as TournamentEntry).id,
    athlete_id: input.athleteId ?? null,
    full_name_snapshot: fullName,
    slot: 1,
    role: 'athlete',
    is_junior: isJunior,
  })
  if (rosterError) {
    await supabase.from('tournament_entries').delete().eq('id', (entry as TournamentEntry).id)
    throw rosterError
  }

  return entry as TournamentEntry
}

export async function replaceEntryRoster(
  entryId: string,
  members: {
    athleteId?: string | null
    fullName: string
    role: RosterRole
    slot: number
    isJunior?: boolean
  }[],
): Promise<void> {
  const { error: delError } = await supabase.from('tournament_roster_members').delete().eq('entry_id', entryId)
  if (delError) throw delError
  if (members.length === 0) return
  const { error } = await supabase.from('tournament_roster_members').insert(
    members.map((m) => ({
      entry_id: entryId,
      athlete_id: m.athleteId ?? null,
      full_name_snapshot: m.fullName.trim(),
      slot: m.slot,
      role: m.role,
      is_junior: Boolean(m.isJunior),
    })),
  )
  if (error) throw error
}

export async function fetchAthleteDraws(tournamentId: string): Promise<AthleteDraw[]> {
  const { data, error } = await supabase
    .from('athlete_draws')
    .select('*')
    .eq('tournament_id', tournamentId)
    .order('tour_number')
    .order('mini_number')
    .order('sector')
  if (error) throw error
  return (data ?? []) as AthleteDraw[]
}

export async function upsertAthleteDraws(
  tournamentId: string,
  rows: Omit<AthleteDraw, 'id' | 'created_at' | 'tournament_id'>[],
): Promise<void> {
  if (rows.length === 0) return
  const { error } = await supabase.from('athlete_draws').upsert(
    rows.map((row) => ({
      tournament_id: tournamentId,
      roster_member_id: row.roster_member_id,
      tour_number: row.tour_number,
      mini_number: row.mini_number,
      zone: row.zone,
      sector: row.sector,
    })),
    { onConflict: 'roster_member_id,tour_number,mini_number' },
  )
  if (error) throw error
}

export async function clearAthleteDraws(tournamentId: string): Promise<void> {
  const { error } = await supabase.from('athlete_draws').delete().eq('tournament_id', tournamentId)
  if (error) throw error
}

/** Полный сброс жеребьёвки: athlete_draws, бумажки у roster/entries, start_zone. */
export async function resetTournamentDraw(tournamentId: string): Promise<void> {
  await clearAthleteDraws(tournamentId)

  const { data: entries, error: entriesError } = await supabase
    .from('tournament_entries')
    .select('id')
    .eq('tournament_id', tournamentId)
  if (entriesError) throw entriesError
  const entryIds = (entries ?? []).map((row) => row.id as string)

  if (entryIds.length > 0) {
    const { error: rosterError } = await supabase
      .from('tournament_roster_members')
      .update({ draw_slip_id: null })
      .in('entry_id', entryIds)
    if (rosterError) throw rosterError
  }

  const { error: entryError } = await supabase
    .from('tournament_entries')
    .update({ draw_slip_id: null, start_zone: null })
    .eq('tournament_id', tournamentId)
  if (entryError) throw entryError
}

/** Удалить все заявки турнира (составы и уловы — по каскаду БД). */
export async function deleteAllEntries(tournamentId: string): Promise<void> {
  const { error } = await supabase.from('tournament_entries').delete().eq('tournament_id', tournamentId)
  if (error) throw error
}

/**
 * Случайная жеребьёвка: в каждом туре спортсмен получает одну зону на все мини-туры;
 * секторы внутри зоны тура не повторяются.
 */
/**
 * Случайные сектора. Пары из одной заявки (`entryAthleteIds` длины 2) в I туре
 * получают разные зоны; во II+ — противоположные стартовым (A/B).
 */
export function generateAthleteDraws(input: {
  format: TournamentFormat
  rosterMemberIds: string[]
  /** Группы athlete id по заявке; пара из 2 → opposite zones в туре 1. */
  entryAthleteIds?: string[][]
  sectorsPerZone?: number
  /** Только зоны: sector всегда 1, без пула секторов. */
  zonesOnly?: boolean
}): Omit<AthleteDraw, 'id' | 'created_at' | 'tournament_id'>[] {
  const sectorsPerZone = input.sectorsPerZone ?? 40
  const zonesOnly = Boolean(input.zonesOnly ?? input.format.draw.zonesOnly)
  const zones = zoneCodes(input.format)
  if (zones.length === 0) throw new Error('В формате нет зон')
  const ids = [...input.rosterMemberIds]
  const groups =
    input.entryAthleteIds?.map((g) => g.filter((id) => ids.includes(id))).filter((g) => g.length > 0) ??
    ids.map((id) => [id])
  const result: Omit<AthleteDraw, 'id' | 'created_at' | 'tournament_id'>[] = []

  const assignTour1Zones = (): Map<string, string> => {
    const zoneOf = new Map<string, string>()
    const counts = new Map<string, number>(zones.map((z) => [z, 0]))
    const twoZone = zones.length === 2

    for (const group of groups) {
      if (twoZone && group.length === 2) {
        const flip = Math.random() < 0.5
        const z0 = zones[0]!
        const z1 = zones[1]!
        zoneOf.set(group[0]!, flip ? z0 : z1)
        zoneOf.set(group[1]!, flip ? z1 : z0)
        counts.set(z0, (counts.get(z0) ?? 0) + 1)
        counts.set(z1, (counts.get(z1) ?? 0) + 1)
      }
    }

    const remaining = ids.filter((id) => !zoneOf.has(id)).sort(() => Math.random() - 0.5)
    for (const id of remaining) {
      let best = zones[0]!
      for (const z of zones) {
        if ((counts.get(z) ?? 0) < (counts.get(best) ?? 0)) best = z
      }
      zoneOf.set(id, best)
      counts.set(best, (counts.get(best) ?? 0) + 1)
    }
    return zoneOf
  }

  const tour1Zones = assignTour1Zones()

  for (const tour of input.format.structure.tours) {
    const zoneOf = new Map<string, string>()
    for (const id of ids) {
      const start = tour1Zones.get(id)!
      zoneOf.set(id, zoneFor(input.format, start, tour.number) ?? start)
    }

    for (const zone of zones) {
      const inZone = ids.filter((id) => zoneOf.get(id) === zone)
      const sectors = zonesOnly
        ? null
        : Array.from({ length: Math.max(sectorsPerZone, inZone.length) }, (_, i) => i + 1)
      for (let mini = 1; mini <= tour.minis; mini += 1) {
        const sectorPool = sectors ? [...sectors].sort(() => Math.random() - 0.5) : null
        inZone.forEach((rosterMemberId, index) => {
          result.push({
            roster_member_id: rosterMemberId,
            tour_number: tour.number,
            mini_number: mini,
            zone,
            sector: zonesOnly ? 1 : (sectorPool![index] ?? index + 1),
          })
        })
      }
    }
  }
  return result
}

/** Строки athlete_draws на все tour×mini: тур 1 = startZone, дальше opposite (A/B). */
export function buildZoneOnlyDrawRows(
  format: TournamentFormat,
  rosterMemberId: string,
  startZone: ZoneCode,
): Omit<AthleteDraw, 'id' | 'created_at' | 'tournament_id'>[] {
  const rows: Omit<AthleteDraw, 'id' | 'created_at' | 'tournament_id'>[] = []
  for (const tour of format.structure.tours) {
    const zone = (zoneFor(format, startZone, tour.number) as ZoneCode) ?? startZone
    for (let mini = 1; mini <= tour.minis; mini += 1) {
      rows.push({
        roster_member_id: rosterMemberId,
        tour_number: tour.number,
        mini_number: mini,
        zone,
        sector: 1,
      })
    }
  }
  return rows
}

/**
 * Zones-only: назначить зону спортсмену; напарник из пары (2 athlete) получает opposite.
 * Сбрасывает draw_slip_id и пишет athlete_draws с sector=1.
 */
export async function setAthleteZoneDraw(input: {
  tournamentId: string
  rosterMemberId: string
  zone: ZoneCode
  format: TournamentFormat
}): Promise<void> {
  const { tournamentId, rosterMemberId, zone, format } = input

  const { data: member, error: memberError } = await supabase
    .from('tournament_roster_members')
    .select('id, entry_id, role, entry:tournament_entries!inner(id, tournament_id)')
    .eq('id', rosterMemberId)
    .single()
  if (memberError) throw memberError
  const memberEntry = (
    Array.isArray(member.entry) ? member.entry[0] : member.entry
  ) as { tournament_id: string } | null
  if (!memberEntry || memberEntry.tournament_id !== tournamentId) {
    throw new Error('Спортсмен не из этого турнира')
  }
  if (member.role !== 'athlete') {
    throw new Error('Жеребьёвка только для спортсменов')
  }

  const { data: athletes, error: athletesError } = await supabase
    .from('tournament_roster_members')
    .select('id')
    .eq('entry_id', member.entry_id)
    .eq('role', 'athlete')
  if (athletesError) throw athletesError

  const athleteIds = (athletes ?? []).map((row) => row.id as string)
  const assignments = new Map<string, ZoneCode>()
  assignments.set(rosterMemberId, zone)

  if (athleteIds.length === 2) {
    const partnerId = athleteIds.find((id) => id !== rosterMemberId)
    const partnerZone = oppositeZone(zone)
    if (partnerId && partnerZone) assignments.set(partnerId, partnerZone)
  }

  const clearIds = [...assignments.keys()]
  const { error: slipClearError } = await supabase
    .from('tournament_roster_members')
    .update({ draw_slip_id: null })
    .in('id', clearIds)
  if (slipClearError) throw slipClearError

  const { error: drawClearError } = await supabase
    .from('athlete_draws')
    .delete()
    .eq('tournament_id', tournamentId)
    .in('roster_member_id', clearIds)
  if (drawClearError) throw drawClearError

  const rows = [...assignments.entries()].flatMap(([id, startZone]) =>
    buildZoneOnlyDrawRows(format, id, startZone),
  )
  await upsertAthleteDraws(tournamentId, rows)
}

export async function updateEntryZone(entryId: string, startZone: ZoneCode): Promise<void> {
  const { error } = await supabase
    .from('tournament_entries')
    .update({ start_zone: startZone })
    .eq('id', entryId)
  if (error) throw error
}

export async function updateEntryZones(entryIds: string[], startZone: ZoneCode): Promise<void> {
  if (entryIds.length === 0) return
  const { error } = await supabase
    .from('tournament_entries')
    .update({ start_zone: startZone })
    .in('id', entryIds)
  if (error) throw error
}

export async function fetchDrawSlips(tournamentId: string): Promise<DrawSlip[]> {
  const { data, error } = await supabase
    .from('draw_slips')
    .select('*, sectors:draw_slip_sectors(*)')
    .eq('tournament_id', tournamentId)
    .order('sort_order')
    .order('code')
  if (error) throw error
  return (data ?? []) as DrawSlip[]
}

export async function countDrawSlips(tournamentId: string): Promise<number> {
  const { count, error } = await supabase
    .from('draw_slips')
    .select('id', { count: 'exact', head: true })
    .eq('tournament_id', tournamentId)
  if (error) throw error
  return count ?? 0
}

async function insertSlipPack(tournamentId: string, pack: SlipPackCard[]): Promise<void> {
  if (pack.length === 0) return

  const { data: slips, error } = await supabase
    .from('draw_slips')
    .insert(
      pack.map((card) => ({
        tournament_id: tournamentId,
        code: card.code,
        start_zone: card.start_zone,
        sort_order: card.sort_order,
      })),
    )
    .select('id, code')
  if (error) throw error

  const idByCode = new Map((slips ?? []).map((row) => [row.code as string, row.id as string]))
  const sectorRows = pack.flatMap((card) => {
    const slipId = idByCode.get(card.code)
    if (!slipId) return []
    return card.sectors.map((sector) => ({
      slip_id: slipId,
      tour_number: sector.tour_number,
      mini_number: sector.mini_number,
      sector_number: sector.sector_number,
    }))
  })
  if (sectorRows.length === 0) return
  const { error: sectorError } = await supabase.from('draw_slip_sectors').insert(sectorRows)
  if (sectorError) throw sectorError
}

/**
 * Создаёт пакет бумажек турнира по формату.
 * @param replace — удалить текущий пакет и залить заново (только если нет назначений).
 */
export async function seedDrawSlipsForTournament(
  tournamentId: string,
  format: TournamentFormat,
  options?: { replace?: boolean },
): Promise<{ seeded: number; packId: string | null }> {
  const pack = slipPackForFormat(format)
  if (!pack) return { seeded: 0, packId: null }

  const existing = await countDrawSlips(tournamentId)
  if (existing > 0 && !options?.replace) {
    return { seeded: 0, packId: slipPackIdForFormat(format) }
  }

  if (existing > 0 && options?.replace) {
    const assigned = await countAssignedDrawSlips(tournamentId)
    if (assigned > 0) {
      throw new Error('Нельзя перезалить бумажки: уже есть назначения командам или спортсменам')
    }
    const { error: delError } = await supabase.from('draw_slips').delete().eq('tournament_id', tournamentId)
    if (delError) throw delError
  }

  await insertSlipPack(tournamentId, pack)
  return {
    seeded: pack.length,
    packId: slipPackIdForFormat(format),
  }
}

export async function countAssignedDrawSlips(tournamentId: string): Promise<number> {
  const { data: entries, error } = await supabase
    .from('tournament_entries')
    .select('id, draw_slip_id, roster:tournament_roster_members(draw_slip_id)')
    .eq('tournament_id', tournamentId)
  if (error) throw error

  let n = 0
  for (const entry of entries ?? []) {
    if (entry.draw_slip_id) n += 1
    for (const member of (entry.roster as { draw_slip_id: string | null }[] | null) ?? []) {
      if (member.draw_slip_id) n += 1
    }
  }
  return n
}

export async function setEntryDrawSlip(entryId: string, slipId: string | null): Promise<void> {
  const { data: entry, error: entryError } = await supabase
    .from('tournament_entries')
    .select('id, tournament_id')
    .eq('id', entryId)
    .single()
  if (entryError) throw entryError

  if (!slipId) {
    const { error } = await supabase
      .from('tournament_entries')
      .update({ draw_slip_id: null, start_zone: null })
      .eq('id', entryId)
    if (error) throw error
    return
  }

  const { data: slip, error: slipError } = await supabase
    .from('draw_slips')
    .select('id, start_zone, tournament_id')
    .eq('id', slipId)
    .single()
  if (slipError) throw slipError
  if (slip.tournament_id !== entry.tournament_id) {
    throw new Error('Бумажка принадлежит другому турниру')
  }

  const { error } = await supabase
    .from('tournament_entries')
    .update({ draw_slip_id: slipId, start_zone: slip.start_zone as ZoneCode })
    .eq('id', entryId)
  if (error) {
    if (error.code === '23505') {
      throw new Error('Эта бумажка уже прикреплена к другой команде')
    }
    throw error
  }
}

/** Выдать бумажку спортсмену (individual): roster.draw_slip_id + athlete_draws. */
export async function setAthleteDrawSlip(input: {
  tournamentId: string
  rosterMemberId: string
  slipId: string | null
}): Promise<void> {
  const { tournamentId, rosterMemberId, slipId } = input

  const { data: member, error: memberError } = await supabase
    .from('tournament_roster_members')
    .select('id, entry_id, entry:tournament_entries!inner(id, tournament_id)')
    .eq('id', rosterMemberId)
    .single()
  if (memberError) throw memberError
  const memberEntry = (
    Array.isArray(member.entry) ? member.entry[0] : member.entry
  ) as { tournament_id: string } | null
  const entryTournamentId = memberEntry?.tournament_id
  if (!entryTournamentId || entryTournamentId !== tournamentId) {
    throw new Error('Спортсмен не из этого турнира')
  }

  if (!slipId) {
    const { error } = await supabase
      .from('tournament_roster_members')
      .update({ draw_slip_id: null })
      .eq('id', rosterMemberId)
    if (error) throw error
    const { error: clearError } = await supabase
      .from('athlete_draws')
      .delete()
      .eq('tournament_id', tournamentId)
      .eq('roster_member_id', rosterMemberId)
    if (clearError) throw clearError
    return
  }

  const { data: slip, error: slipError } = await supabase
    .from('draw_slips')
    .select('*, sectors:draw_slip_sectors(*)')
    .eq('id', slipId)
    .single()
  if (slipError) throw slipError
  if (slip.tournament_id !== tournamentId) {
    throw new Error('Бумажка принадлежит другому турниру')
  }

  const { data: taken, error: takenError } = await supabase
    .from('tournament_roster_members')
    .select('id, entry:tournament_entries!inner(tournament_id)')
    .eq('draw_slip_id', slipId)
    .neq('id', rosterMemberId)
  if (takenError) throw takenError
  const conflict = (taken ?? []).some((row) => {
    const entry = (Array.isArray(row.entry) ? row.entry[0] : row.entry) as {
      tournament_id: string
    } | null
    return entry?.tournament_id === tournamentId
  })
  if (conflict) {
    throw new Error('Эта бумажка уже выдана другому спортсмену')
  }

  // Пара из одной заявки: в I туре разные стартовые зоны
  const startZone = slip.start_zone as ZoneCode
  const { data: teammates, error: teammatesError } = await supabase
    .from('tournament_roster_members')
    .select('id, draw_slip_id, role')
    .eq('entry_id', member.entry_id)
    .eq('role', 'athlete')
    .neq('id', rosterMemberId)
  if (teammatesError) throw teammatesError

  const partnerSlipIds = (teammates ?? [])
    .map((row) => row.draw_slip_id as string | null)
    .filter((id): id is string => Boolean(id))
  if (partnerSlipIds.length > 0) {
    const { data: partnerSlips, error: partnerSlipsError } = await supabase
      .from('draw_slips')
      .select('id, start_zone')
      .in('id', partnerSlipIds)
    if (partnerSlipsError) throw partnerSlipsError
    const sameZone = (partnerSlips ?? []).some((row) => row.start_zone === startZone)
    if (sameZone) {
      throw new Error(
        `У напарника уже зона ${startZone}. Нужна бумажка зоны ${oppositeZone(startZone) ?? 'другой'}`,
      )
    }
  }

  const { error: assignError } = await supabase
    .from('tournament_roster_members')
    .update({ draw_slip_id: slipId })
    .eq('id', rosterMemberId)
  if (assignError) throw assignError

  const sectors = (slip.sectors ?? []) as {
    tour_number: number
    mini_number: number
    sector_number: number
  }[]
  const rows = sectors.map((sector) => {
    const zone =
      sector.tour_number === 1 ? startZone : (oppositeZone(startZone) as ZoneCode)
    return {
      roster_member_id: rosterMemberId,
      tour_number: sector.tour_number,
      mini_number: sector.mini_number,
      zone,
      sector: sector.sector_number,
    }
  })

  const { error: clearError } = await supabase
    .from('athlete_draws')
    .delete()
    .eq('tournament_id', tournamentId)
    .eq('roster_member_id', rosterMemberId)
  if (clearError) throw clearError
  await upsertAthleteDraws(tournamentId, rows)
}

export async function lockAllRosters(tournamentId: string): Promise<void> {
  const { error } = await supabase
    .from('tournament_entries')
    .update({ roster_locked_at: new Date().toISOString() })
    .eq('tournament_id', tournamentId)
    .is('roster_locked_at', null)
  if (error) throw error
}

export async function deleteEntry(entryId: string): Promise<void> {
  const { error } = await supabase.from('tournament_entries').delete().eq('id', entryId)
  if (error) throw error
}

export async function updateTournamentRules(
  tournamentId: string,
  rulesContent: string,
): Promise<void> {
  const { error } = await supabase
    .from('tournaments')
    .update({ rules_content: rulesContent, rules_updated_at: new Date().toISOString() })
    .eq('id', tournamentId)
  if (error) throw error
}

export async function lockTournamentRules(tournamentId: string): Promise<void> {
  const { error } = await supabase
    .from('tournaments')
    .update({ rules_locked_at: new Date().toISOString() })
    .eq('id', tournamentId)
  if (error) throw error
}

export async function deleteTournament(tournamentId: string): Promise<void> {
  const { error } = await supabase.from('tournaments').delete().eq('id', tournamentId)
  if (error) throw error
}

/** Отладочный перезапуск: то же расписание на новую дату, без уловов, сдвига и паузы. */
export async function restartTournament(tournamentId: string, eventDate: string): Promise<void> {
  const segments = await fetchSegments(tournamentId)
  for (const segment of segments) {
    const start = minskClock(segment.planned_starts_at)
    const end = minskClock(segment.planned_ends_at)
    const { error } = await supabase
      .from('schedule_segments')
      .update({
        planned_starts_at: minskIso(eventDate, start.hour, start.minute),
        planned_ends_at: minskIso(eventDate, end.hour, end.minute),
      })
      .eq('id', segment.id)
    if (error) throw error
  }

  const { data: entries, error: entryError } = await supabase
    .from('tournament_entries')
    .select('id')
    .eq('tournament_id', tournamentId)
  if (entryError) throw entryError
  const entryIds = (entries ?? []).map((entry) => entry.id as string)
  if (entryIds.length > 0) {
    const { error: revisionError } = await supabase.from('catch_revisions').delete().in('entry_id', entryIds)
    if (revisionError) throw revisionError
    const { error: catchError } = await supabase.from('catches').delete().in('entry_id', entryIds)
    if (catchError) throw catchError
  }

  const { error } = await supabase
    .from('tournaments')
    .update({
      event_date: eventDate,
      status: 'live',
      schedule_delay_minutes: 0,
      schedule_paused_at: null,
      live_phase_override: null,
      rules_locked_at: null,
    })
    .eq('id', tournamentId)
  if (error) throw error
}

export async function updateTournamentMeta(
  tournamentId: string,
  patch: Partial<
    Pick<
      Tournament,
      | 'name'
      | 'location'
      | 'status'
      | 'organizers'
      | 'event_date'
      | 'league_id'
      | 'format'
      | 'zero_place_is_group_size_plus_one'
      | 'venue_map'
      | 'map_mode'
      | 'draw_zones_only'
    >
  >,
): Promise<void> {
  const payload = { ...patch } as Record<string, unknown>
  if (patch.format) {
    payload.zero_place_is_group_size_plus_one = zeroPlacePlusOne(patch.format)
  }
  const { error } = await supabase.from('tournaments').update(payload).eq('id', tournamentId)
  if (error) throw error
}

export async function updateVenueMap(tournamentId: string, venueMap: VenueMap | null): Promise<void> {
  const { error } = await supabase
    .from('tournaments')
    .update({ venue_map: venueMap })
    .eq('id', tournamentId)
  if (error) throw error
}

export async function updateScheduleOps(
  tournamentId: string,
  patch: Partial<
    Pick<Tournament, 'schedule_delay_minutes' | 'schedule_paused_at' | 'live_phase_override'>
  >,
): Promise<void> {
  const { error } = await supabase.from('tournaments').update(patch).eq('id', tournamentId)
  if (error) throw error
}

/** Переписывает границы дня. Сдвиг, пауза и override сбрасываются.
 *  Лишние окна (в т.ч. устаревшие мини-туры вне формата) удаляются вместе с mini_tours.
 *  `protectedFishingKeys` — ключи ловли текущего формата; их нельзя выкинуть из черновика. */
export async function saveScheduleDraft(
  tournamentId: string,
  rows: ScheduleWriteRow[],
  protectedFishingKeys: string[] = FISHING_KEYS,
): Promise<void> {
  const keepIds = new Set(rows.flatMap((row) => (row.id ? [row.id] : [])))
  const draftKeys = new Set(rows.map((row) => row.key))
  const protectedKeys = new Set(protectedFishingKeys)

  for (const key of protectedKeys) {
    if (!draftKeys.has(key)) {
      throw new Error(`В расписании должно остаться окно ловли «${key}»`)
    }
  }

  for (const row of rows) {
    if (!row.id) continue
    const { error } = await supabase
      .from('schedule_segments')
      .update({
        title: row.title,
        sort_order: row.sortOrder,
        planned_starts_at: row.startsAt,
        planned_ends_at: row.endsAt,
        window_kind: row.windowKind,
        move_tour: row.moveTour,
        move_mini: row.moveMini,
      })
      .eq('id', row.id)
    if (error) throw error
  }

  const { data: existing, error: listError } = await supabase
    .from('schedule_segments')
    .select('id, key')
    .eq('tournament_id', tournamentId)
  if (listError) throw listError
  const removeIds = (existing ?? [])
    .filter((row) => !keepIds.has(row.id as string))
    .map((row) => row.id as string)
  if (removeIds.length > 0) {
    const { error: miniDelError } = await supabase.from('mini_tours').delete().in('segment_id', removeIds)
    if (miniDelError) throw miniDelError
    const { error } = await supabase.from('schedule_segments').delete().in('id', removeIds)
    if (error) throw error
  }

  const fresh = rows.filter((row) => !row.id)
  if (fresh.length > 0) {
    const { error } = await supabase.from('schedule_segments').insert(
      fresh.map((row) => ({
        tournament_id: tournamentId,
        key: row.key,
        title: row.title,
        sort_order: row.sortOrder,
        planned_starts_at: row.startsAt,
        planned_ends_at: row.endsAt,
        window_kind: row.windowKind,
        move_tour: row.moveTour,
        move_mini: row.moveMini,
      })),
    )
    if (error) throw error
  }

  const { error } = await supabase
    .from('tournaments')
    .update({
      schedule_delay_minutes: 0,
      schedule_paused_at: null,
      live_phase_override: null,
    })
    .eq('id', tournamentId)
  if (error) throw error
}

async function writeCatchRevision(row: {
  catchId: string | null
  entryId: string
  miniTourId: string
  weightGrams: number
  action: 'insert' | 'update' | 'delete'
  rosterMemberId?: string | null
}): Promise<void> {
  const { error } = await supabase.from('catch_revisions').insert({
    catch_id: row.catchId,
    entry_id: row.entryId,
    mini_tour_id: row.miniTourId,
    weight_grams: row.weightGrams,
    action: row.action,
    roster_member_id: row.rosterMemberId ?? null,
  })
  if (error) throw error
}

export async function addCatch(input: {
  entryId: string
  miniTourId: string
  weightGrams: number
  userId: string
  tournamentId?: string
  rosterMemberId?: string | null
  species?: string | null
  lengthMm?: number | null
  counted?: boolean
}): Promise<CatchRow> {
  const { data, error } = await supabase
    .from('catches')
    .insert({
      entry_id: input.entryId,
      mini_tour_id: input.miniTourId,
      weight_grams: input.weightGrams,
      created_by: input.userId,
      roster_member_id: input.rosterMemberId ?? null,
      ...(input.tournamentId ? { tournament_id: input.tournamentId } : {}),
      ...(input.species != null ? { species: input.species } : {}),
      ...(input.lengthMm != null ? { length_mm: input.lengthMm } : {}),
      ...(input.counted != null ? { counted: input.counted } : {}),
    })
    .select('*')
    .single()
  if (error) throw error
  const created = data as CatchRow
  try {
    await writeCatchRevision({
      catchId: created.id,
      entryId: created.entry_id,
      miniTourId: created.mini_tour_id,
      weightGrams: created.weight_grams,
      action: 'insert',
      rosterMemberId: created.roster_member_id,
    })
  } catch (revisionError) {
    await supabase.from('catches').delete().eq('id', created.id)
    throw revisionError
  }
  return created
}

export async function deleteCatch(catchId: string): Promise<void> {
  const { data, error: readError } = await supabase
    .from('catches')
    .select('id, entry_id, mini_tour_id, weight_grams')
    .eq('id', catchId)
    .maybeSingle()
  if (readError) throw readError
  if (!data) throw new Error('Улов уже удалён')
  await writeCatchRevision({
    catchId: data.id,
    entryId: data.entry_id,
    miniTourId: data.mini_tour_id,
    weightGrams: data.weight_grams,
    action: 'delete',
  })
  const { error } = await supabase.from('catches').delete().eq('id', catchId)
  if (error) throw error
}

export async function updateCatchWeight(catchId: string, weightGrams: number): Promise<void> {
  const { data, error: readError } = await supabase
    .from('catches')
    .select('entry_id, mini_tour_id, weight_grams')
    .eq('id', catchId)
    .single()
  if (readError) throw readError
  if (data.weight_grams === weightGrams) return
  const { error } = await supabase
    .from('catches')
    .update({ weight_grams: weightGrams })
    .eq('id', catchId)
  if (error) throw error
  try {
    await writeCatchRevision({
      catchId,
      entryId: data.entry_id,
      miniTourId: data.mini_tour_id,
      weightGrams: data.weight_grams,
      action: 'update',
    })
  } catch (revisionError) {
    await supabase.from('catches').update({ weight_grams: data.weight_grams }).eq('id', catchId)
    throw revisionError
  }
}

export async function fetchCatchRevisions(entryIds: string[]): Promise<CatchRevision[]> {
  if (entryIds.length === 0) return []
  const { data, error } = await supabase
    .from('catch_revisions')
    .select('*')
    .in('entry_id', entryIds)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as CatchRevision[]
}

export async function fetchJudgeCandidates(): Promise<JudgeCandidate[]> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name, role')
    .eq('role', 'judge')
    .order('full_name')
  if (error) throw error
  return (data ?? []) as JudgeCandidate[]
}

export async function fetchZoneJudges(tournamentId: string): Promise<ZoneJudgeRow[]> {
  const { data, error } = await supabase
    .from('tournament_zone_judges')
    .select('*, profile:profiles(id, full_name, role)')
    .eq('tournament_id', tournamentId)
    .order('zone')
  if (error) throw error
  return (data ?? []).map((row) => {
    const r = row as ZoneJudgeRow & { profile?: ZoneJudgeRow['profile'] | ZoneJudgeRow['profile'][] }
    const profile = Array.isArray(r.profile) ? r.profile[0] : r.profile
    return { ...r, profile }
  })
}

/** Назначения текущего судьи на live/published турниры. */
export async function fetchMyZoneAssignments(userId: string): Promise<ZoneJudgeAssignment[]> {
  const { data, error } = await supabase
    .from('tournament_zone_judges')
    .select(`id, tournament_id, user_id, zone, tournament:tournaments!inner(${TOURNAMENT_CARD_SELECT})`)
    .eq('user_id', userId)
    .in('tournament.status', ['live', 'published'])
    .order('event_date', { ascending: false, foreignTable: 'tournaments' })
  if (error) throw error
  return (data ?? []).flatMap((row) => {
    const raw = row as {
      id: string
      tournament_id: string
      user_id: string
      zone: ZoneCode
      tournament: Record<string, unknown> | Record<string, unknown>[] | null
    }
    const tournamentRow = Array.isArray(raw.tournament) ? raw.tournament[0] : raw.tournament
    const tournament = asTournamentCard(tournamentRow ?? null)
    if (!tournament) return []
    return [
      {
        id: raw.id,
        tournament_id: raw.tournament_id,
        user_id: raw.user_id,
        zone: raw.zone,
        tournament,
      },
    ]
  })
}

export async function setZoneJudge(input: {
  tournamentId: string
  userId: string
  zone: ZoneCode
}): Promise<ZoneJudgeRow> {
  const { data, error } = await supabase
    .from('tournament_zone_judges')
    .upsert(
      {
        tournament_id: input.tournamentId,
        user_id: input.userId,
        zone: input.zone,
      },
      { onConflict: 'tournament_id,user_id' },
    )
    .select('*, profile:profiles(id, full_name, role)')
    .single()
  if (error) throw error
  const r = data as ZoneJudgeRow & { profile?: ZoneJudgeRow['profile'] | ZoneJudgeRow['profile'][] }
  const profile = Array.isArray(r.profile) ? r.profile[0] : r.profile
  return { ...r, profile }
}

export async function removeZoneJudge(id: string): Promise<void> {
  const { error } = await supabase.from('tournament_zone_judges').delete().eq('id', id)
  if (error) throw error
}

/** Закончить / продолжить взвешивание зоны (флаг на всех судьях зоны). */
export async function setZoneWeighingCompleted(input: {
  tournamentId: string
  zone: ZoneCode
  completed: boolean
}): Promise<void> {
  const { error } = await supabase.rpc('set_zone_weighing_completed', {
    p_tournament_id: input.tournamentId,
    p_zone: input.zone,
    p_completed: input.completed,
  })
  if (error) throw error
}

export function isZoneWeighingCompleted(judges: ZoneJudgeRow[], zone: ZoneCode | null | undefined): boolean {
  if (!zone) return false
  return judges.some((j) => j.zone === zone && Boolean(j.weighing_completed_at))
}

export async function fetchProfilesByIds(
  ids: string[],
): Promise<Map<string, { id: string; full_name: string | null }>> {
  const unique = [...new Set(ids.filter(Boolean))]
  const map = new Map<string, { id: string; full_name: string | null }>()
  if (unique.length === 0) return map

  const { data, error } = await supabase.from('profiles').select('id, full_name').in('id', unique)
  if (error) throw error
  for (const p of data ?? []) {
    map.set(p.id, { id: p.id, full_name: p.full_name })
  }
  return map
}

export async function cheerSet(
  tournamentId: string,
  entryId: string,
  spectatorKey: string,
  on: boolean,
): Promise<void> {
  const { error } = await supabase.rpc('cheer_set', {
    p_tournament_id: tournamentId,
    p_entry_id: entryId,
    p_spectator_key: spectatorKey,
    p_on: on,
  })
  if (error) throw error
}

export async function cheerCounts(tournamentId: string): Promise<Map<string, number>> {
  const { data, error } = await supabase.rpc('cheer_counts', { p_tournament_id: tournamentId })
  if (error) throw error
  const map = new Map<string, number>()
  for (const row of data ?? []) {
    const entryId = (row as { entry_id?: string }).entry_id
    const fans = (row as { fans?: number }).fans
    if (typeof entryId === 'string' && typeof fans === 'number') map.set(entryId, fans)
  }
  return map
}

export async function cheerMine(tournamentId: string, spectatorKey: string): Promise<string[]> {
  const { data, error } = await supabase.rpc('cheer_mine', {
    p_tournament_id: tournamentId,
    p_spectator_key: spectatorKey,
  })
  if (error) throw error
  return ((data ?? []) as Array<{ entry_id?: string }>)
    .map((row) => row.entry_id)
    .filter((id): id is string => typeof id === 'string')
}

export type { TournamentRosterMember }
