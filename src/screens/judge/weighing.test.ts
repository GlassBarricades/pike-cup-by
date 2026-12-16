import { describe, expect, it } from 'vitest'
import { BOOR_INDIVIDUAL_TEAM_FORMAT, PIKECUP_FORMAT, scoringCatches } from '../../features/tournament/formats'
import type { AthleteDraw, CatchRow, MiniTour, TournamentEntry, ZoneCode } from '../../features/tournament/types'
import {
  describeCatch, matchesSearch, matchingNewCatch, miniWeight, scoringSpeciesOptions, selectedSpecies,
  subjectsForMini, zoneJournal, type WeighInput,
} from './weighing'

const one: MiniTour = { id: 'm1', tournament_id: 't', tour_number: 1, mini_number: 1, segment_id: 's1' }
const two: MiniTour = { ...one, id: 'm2', mini_number: 2, segment_id: 's2' }
const next: MiniTour = { ...one, id: 'm3', tour_number: 2, segment_id: 's3' }
const entry: TournamentEntry = {
  id: 'e', team_id: 'a', team_name_snapshot: 'Волна', contact_phone: null, start_zone: 'A', tournament_id: 't',
  draw_slip_id: null, status: 'confirmed', quota: 'open', roster_locked_at: null,
  roster: [
    { id: 'p', entry_id: 'e', athlete_id: 'a', full_name_snapshot: 'Иван', slot: 1, role: 'athlete', is_junior: false },
    { id: 'q', entry_id: 'e', athlete_id: 'b', full_name_snapshot: 'Олег', slot: 2, role: 'captain', is_junior: false },
  ],
}
function draw(mini: MiniTour, zone: ZoneCode, memberId = 'p'): AthleteDraw {
  return {
    id: 'd' + mini.id, tournament_id: 't', zone, sector: 12, roster_member_id: memberId,
    tour_number: mini.tour_number, mini_number: mini.mini_number, created_at: '',
  }
}
const data = {
  format: BOOR_INDIVIDUAL_TEAM_FORMAT, zone: 'A' as const, entries: [entry],
  draws: [draw(one, 'A'), draw(one, 'A', 'q'), draw(two, 'B')], zonesOnly: false,
}
const row: CatchRow = {
  id: 'r', entry_id: 'e', roster_member_id: 'p', mini_tour_id: 'm1',
  species: 'Щука', tournament_id: 't', weight_grams: 840, created_by: 'judge', created_at: '2026-12-19T13:00:00Z',
}
const rows = [row, { ...row, id: 'r2', mini_tour_id: 'm2', weight_grams: 990 }]
const target: WeighInput = {
  subject: subjectsForMini(data, one)[0], mini: one, zone: 'A', manual: false, grams: 840, species: 'Щука',
}

describe('judge board', () => {
  it('only lists assigned athletes in the exact mini-tour, never captains', () => {
    expect(subjectsForMini(data, one).map((person) => person.id)).toEqual(['p'])
    expect(subjectsForMini(data, two)).toEqual([])
    expect(subjectsForMini({ ...data, zone: 'B' }, two)).toHaveLength(1)
  })
  it('keeps entered weight and team/athlete scopes separate across a zone change', () => {
    const group = zoneJournal(data, [one, two], rows).get('p')
    expect(group?.weight).toBe(840)
    expect(group?.items[0].mini.id).toBe('m1')
    expect(miniWeight(target.subject, one, rows)).toBe(840)
    expect(miniWeight(target.subject, two, rows)).toBe(990)
  })
  it('team rows aggregate a full tour and use the correct side of the swap', () => {
    const teams = { ...data, format: PIKECUP_FORMAT }
    const teamRows = rows.map((r) => ({ ...r, roster_member_id: null }))
    expect(subjectsForMini(teams, one)[0].memberId).toBeUndefined()
    expect(subjectsForMini(teams, next)).toEqual([])
    expect(subjectsForMini({ ...teams, zone: 'B' }, next)[0].id).toBe('e')
    expect(zoneJournal(teams, [one, two], teamRows).get('e')?.weight).toBe(1830)
  })
  it('matches sector, name and team, and omits sectors for zones-only events', () => {
    for (const search of ['12', 'ИваН', ' ВолНа ']) expect(matchesSearch(target.subject, search)).toBe(true)
    const hidden = subjectsForMini({ ...data, zonesOnly: true }, one)[0]
    expect(hidden.sector).toBeNull()
    expect(matchesSearch(hidden, '12')).toBe(false)
  })
  it('records weight alone for both default formats, with no synthetic species', () => {
    for (const format of [PIKECUP_FORMAT, BOOR_INDIVIDUAL_TEAM_FORMAT]) {
      const options = scoringSpeciesOptions(format)
      expect(options).toBeNull()
      const species = selectedSpecies(options, 'Щука')
      expect(species).toBeNull()
      expect(scoringCatches(format, [{ ...row, species }])).toHaveLength(1)
    }
  })
  it('uses the single valid species without an extra step and skips empty lists', () => {
    const format = structuredClone(PIKECUP_FORMAT)
    format.catch.species = { enabled: true, list: [], counted: [] }
    expect(scoringSpeciesOptions(format)).toBeNull()
    format.catch.species.list = ['Щука']
    const species = selectedSpecies(scoringSpeciesOptions(format), null)
    expect(species).toBe('Щука')
    expect(scoringCatches(format, [{ ...row, species }])).toHaveLength(1)
  })
  it('only asks for species where a missing value would drop the result from scoring', () => {
    const format = structuredClone(PIKECUP_FORMAT)
    for (const counted of [[], ['Щука']]) {
      format.catch.species = { enabled: true, list: ['Щука', 'Окунь'], counted }
      const options = scoringSpeciesOptions(format)
      expect(selectedSpecies(options, null)).toBeNull()
      expect(selectedSpecies(options, 'Судак')).toBeNull()
      expect(selectedSpecies(options, 'Щука')).toBe('Щука')
      expect(scoringCatches(format, [{ ...row, species: null }])).toHaveLength(0)
    }
  })
  it('ties the confirmation to the original recipient, grams, fish and mini-tour', () => {
    expect(describeCatch(target)).toBe('Иван · 840 г · Щука · I тур · МТ 1')
  })
  it('does not count an old or unrelated catch as evidence after an uncertain insert', () => {
    expect(matchingNewCatch(target, 'judge', new Set(['r']), rows)).toBe(false)
    expect(matchingNewCatch(target, 'judge', new Set(), rows)).toBe(true)
    for (const changed of [
      { created_by: 'other' }, { roster_member_id: 'q' }, { entry_id: 'other' },
      { mini_tour_id: 'm2' }, { species: 'Окунь' }, { weight_grams: 841 },
    ]) expect(matchingNewCatch(target, 'judge', new Set(), [{ ...row, ...changed }])).toBe(false)
  })
})
