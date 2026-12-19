import type { TournamentFormat } from './types'
import { upgradeV1ToV2 } from './upgrade'

/** Current PikeCup behaviour as v1 seed, upgraded to v2. */
const PIKECUP_V1 = {
  engine: 'pikecup' as const,
  tours: [
    { number: 1, minis: 5 },
    { number: 2, minis: 5 },
  ],
  zones: ['A', 'B'],
  roster: {
    minAthletes: 2,
    maxAthletes: 2,
    captain: false,
    representative: false,
  },
  ranking: {
    group: 'zone_tour' as const,
    zeroPlace: 'group_size_plus_one' as const,
    tieAverage: true,
    separateJuniors: false,
  },
  tiebreakers: ['total_weight' as const, 'last_tour_weight' as const],
  standings: ['team' as const],
  draw: 'pikecup_slips' as const,
}

/**
 * Individually-team BOOR (shore spinning):
 * 2 tours × 3 minis, zones A/B, catch per athlete, team + personal.
 */
const BOOR_V1 = {
  engine: 'individual' as const,
  tours: [
    { number: 1, minis: 3 },
    { number: 2, minis: 3 },
  ],
  zones: ['A', 'B'],
  roster: {
    minAthletes: 2,
    maxAthletes: 2,
    captain: true,
    representative: true,
  },
  ranking: {
    group: 'zone_tour' as const,
    zeroPlace: 'group_size_plus_one' as const,
    tieAverage: true,
    separateJuniors: false,
  },
  tiebreakers: ['total_weight' as const, 'best_tour_weight' as const],
  standings: ['team' as const, 'individual' as const],
  draw: 'per_athlete_sectors' as const,
}

export const PIKECUP_FORMAT: TournamentFormat = upgradeV1ToV2(PIKECUP_V1)

export const BOOR_INDIVIDUAL_TEAM_FORMAT: TournamentFormat = upgradeV1ToV2(BOOR_V1)

/**
 * Poseidon Cup 2026 (shore spinning, team-only):
 * BOOR engine with 2×1 mini @ 150 min, swap_pairs, perch/pike/zander only.
 */
export const POSEIDON_CUP_FORMAT: TournamentFormat = (() => {
  const format = structuredClone(BOOR_INDIVIDUAL_TEAM_FORMAT)
  format.structure.tours = [
    { number: 1, day: 1, minis: 1 },
    { number: 2, day: 1, minis: 1 },
  ]
  format.structure.zoneRotation = 'swap_pairs'
  format.participants.mode = 'teams'
  format.participants.catchUnit = 'athlete'
  format.participants.roster = {
    minAthletes: 2,
    maxAthletes: 2,
    captain: true,
    representative: true,
  }
  format.participants.juniors = { mark: false, separateStandings: false }
  format.catch.species = {
    enabled: true,
    list: ['Окунь', 'Щука', 'Судак'],
    counted: [],
  }
  format.scoring.group = 'zone_tour'
  format.scoring.zeroPlace = 'group_size_plus_one'
  format.scoring.teamScore = 'sum_athlete_places'
  format.scoring.tiebreakers = [{ kind: 'total_weight' }, { kind: 'last_tour_weight' }]
  format.standings = { team: true, individual: false, juniors: false }
  format.draw = {
    level: 'athlete',
    method: 'slips',
    zonesOnly: true,
    slipPackId: 'boor',
  }
  format.setup.scheduleTemplate = {
    ...format.setup.scheduleTemplate,
    fishingMinutes: 150,
    dayStartTime: '09:30',
    extras: [
      { key: 'briefing', title: 'Брифинг', afterTour: 0, afterMini: 0, minutes: 30 },
      { key: 'weighing', title: 'Взвешивание', afterTour: 2, afterMini: 1, minutes: 40 },
    ],
  }
  return format
})()

export const FORMAT_PRESETS = [
  { id: 'pikecup', label: 'PikeCup', format: PIKECUP_FORMAT },
  { id: 'boor_individual', label: 'Западный Кордон (БООР)', format: BOOR_INDIVIDUAL_TEAM_FORMAT },
  { id: 'poseidon_cup', label: 'Poseidon Cup', format: POSEIDON_CUP_FORMAT },
] as const

export type FormatPresetId = (typeof FORMAT_PRESETS)[number]['id']

/** DB presets first; append code presets whose slug is not yet in the library. */
export function mergeFormatPresetSelectOptions(
  dbPresets: { id: string; slug: string; name: string }[],
): { value: string; label: string }[] {
  const dbSlugs = new Set(dbPresets.map((p) => p.slug))
  const fromDb = dbPresets.map((p) => ({ value: p.id, label: p.name }))
  const fromCode = FORMAT_PRESETS.filter((p) => !dbSlugs.has(p.id)).map((p) => ({
    value: p.id,
    label: p.label,
  }))
  if (fromDb.length === 0) return fromCode
  return [...fromDb, ...fromCode]
}

export function cloneFormat(format: TournamentFormat): TournamentFormat {
  return structuredClone(format)
}
