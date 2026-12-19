import { describe, expect, it } from 'vitest'
import {
  daysCount,
  hasIndividualStandings,
  hasTeamStandings,
  scoringCatches,
  zoneFor,
  zoneCodes,
} from './capabilities'
import {
  BOOR_INDIVIDUAL_TEAM_FORMAT,
  PIKECUP_FORMAT,
  POSEIDON_CUP_FORMAT,
  cloneFormat,
  mergeFormatPresetSelectOptions,
} from './presets'
import { tournamentFormatSchema } from './types'

describe('capabilities', () => {
  it('zoneFor swap_pairs flips on second tour', () => {
    expect(zoneFor(PIKECUP_FORMAT, 'A', 1)).toBe('A')
    expect(zoneFor(PIKECUP_FORMAT, 'A', 2)).toBe('B')
    expect(zoneFor(PIKECUP_FORMAT, 'B', 2)).toBe('A')
  })

  it('zoneCodes reads structure.zones', () => {
    expect(zoneCodes(BOOR_INDIVIDUAL_TEAM_FORMAT)).toEqual(['A', 'B'])
  })

  it('scoringCatches drops uncounted and undersized', () => {
    const format = cloneFormat(BOOR_INDIVIDUAL_TEAM_FORMAT)
    format.catch.minFishWeightG = 500
    format.catch.species = { enabled: true, list: ['pike', 'perch'], counted: ['pike'] }
    const kept = scoringCatches(format, [
      { weight_grams: 600, species: 'pike', counted: true },
      { weight_grams: 400, species: 'pike', counted: true },
      { weight_grams: 700, species: 'perch', counted: true },
      { weight_grams: 800, species: 'pike', counted: false },
    ])
    expect(kept).toHaveLength(1)
    expect(kept[0]?.weight_grams).toBe(600)
  })

  it('daysCount respects tour.day', () => {
    const format = cloneFormat(PIKECUP_FORMAT)
    format.structure.tours[1]!.day = 2
    expect(daysCount(format)).toBe(2)
  })
})

describe('POSEIDON_CUP_FORMAT', () => {
  it('is valid v2 schema', () => {
    expect(() => tournamentFormatSchema.parse(POSEIDON_CUP_FORMAT)).not.toThrow()
  })

  it('is team-only standings', () => {
    expect(hasTeamStandings(POSEIDON_CUP_FORMAT)).toBe(true)
    expect(hasIndividualStandings(POSEIDON_CUP_FORMAT)).toBe(false)
    expect(POSEIDON_CUP_FORMAT.participants.mode).toBe('teams')
  })

  it('swap_pairs flips zone on second tour', () => {
    expect(POSEIDON_CUP_FORMAT.structure.zoneRotation).toBe('swap_pairs')
    expect(zoneFor(POSEIDON_CUP_FORMAT, 'A', 1)).toBe('A')
    expect(zoneFor(POSEIDON_CUP_FORMAT, 'A', 2)).toBe('B')
    expect(zoneFor(POSEIDON_CUP_FORMAT, 'B', 2)).toBe('A')
  })

  it('scoringCatches keeps perch/pike/zander and drops others', () => {
    const kept = scoringCatches(POSEIDON_CUP_FORMAT, [
      { weight_grams: 600, species: 'Окунь', counted: true },
      { weight_grams: 900, species: 'Щука', counted: true },
      { weight_grams: 1100, species: 'Судак', counted: true },
      { weight_grams: 800, species: 'Плотва', counted: true },
    ])
    expect(kept).toHaveLength(3)
    expect(kept.map((c) => c.species)).toEqual(['Окунь', 'Щука', 'Судак'])
  })

  it('mergeFormatPresetSelectOptions appends code presets missing from DB', () => {
    const options = mergeFormatPresetSelectOptions([
      { id: 'uuid-pike', slug: 'pikecup', name: 'PikeCup' },
      { id: 'uuid-boor', slug: 'boor_individual', name: 'Западный Кордон (БООР)' },
    ])
    expect(options.map((o) => o.label)).toEqual([
      'PikeCup',
      'Западный Кордон (БООР)',
      'Poseidon Cup',
    ])
    expect(options.find((o) => o.label === 'Poseidon Cup')?.value).toBe('poseidon_cup')
  })
})
