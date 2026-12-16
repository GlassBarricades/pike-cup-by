import { describe, expect, it } from 'vitest'
import { BOOR_INDIVIDUAL_TEAM_FORMAT, cloneFormat, PIKECUP_FORMAT } from '../../features/tournament/formats'
import { computeResults } from '../../features/tournament/formats/results'
import type { CatchRow, MiniTour, Tournament, TournamentEntry } from '../../features/tournament/types'
import { EMPTY_VENUE_MAP } from '../../features/tournament/venueMap'
import { boards, detailLink, hasMap, matchesName, standings } from './standings'

const miniTours: MiniTour[] = [1, 2].map((tour) => ({
  id: 'm' + tour, tournament_id: 't', segment_id: 's' + tour, tour_number: tour, mini_number: 1,
}))
const entries: TournamentEntry[] = (['A', 'B'] as const).map((id, i) => ({
  id, tournament_id: 't', team_id: id, team_name_snapshot: 'Команда ' + id,
  status: 'confirmed', quota: 'open', contact_phone: null, start_zone: id,
  draw_slip_id: null, roster_locked_at: null,
  roster: [{
    id: 'member' + id, entry_id: id, athlete_id: null, slot: 1,
    full_name_snapshot: i ? 'Петров' : 'Семёнов', role: 'athlete', is_junior: i === 1,
  }],
}))
function weigh(entry: string, tour: number, weight: number): CatchRow {
  return {
    id: entry + tour, entry_id: entry, tournament_id: 't', mini_tour_id: 'm' + tour,
    roster_member_id: 'member' + entry, weight_grams: weight, created_by: null, created_at: '',
  }
}
function fixture(catches: CatchRow[], format = PIKECUP_FORMAT, status = 'live') {
  const tournament = { id: 't', format, status } as Tournament
  const results = computeResults({ tournament, entries, catches, miniTours })
  return { tournament, results, catches, miniTours, entries }
}

describe('spectator results', () => {
  it('does not invent ranking for an empty archive or excluded catches', () => {
    const data = fixture([{ ...weigh('A', 1, 1100), counted: false }], PIKECUP_FORMAT, 'finished')
    const board = standings(data, 'team')
    expect(board.started).toBe(false)
    expect(board.rows.map((r) => r.place)).toEqual([null, null])
  })

  it('keeps both starting groups and hides the sum until the group reaches both tours', () => {
    const board = standings(fixture([weigh('B', 1, 810), weigh('B', 2, 900), weigh('A', 1, 380)]), 'team')
    expect(board.rows).toHaveLength(2)
    expect(board.rows.find((row) => row.entryId === 'A')?.sum).toBeNull()
    const b = board.rows.find((row) => row.entryId === 'B')!
    expect(b.sum).toBe(2)
    expect(b.tours.map((row) => [row.zone, row.weight])).toEqual([['B', 810], ['A', 900]])
  })

  it('separates athlete-based scoring from which boards were published', () => {
    const format = cloneFormat(BOOR_INDIVIDUAL_TEAM_FORMAT)
    format.standings.individual = false
    const data = fixture([weigh('A', 1, 210)], format)
    expect(boards(format, data.results).map((item) => item.value)).toEqual(['team'])
    expect(standings(data, 'team').rows.find((row) => row.entryId === 'A')).toMatchObject({
      weight: 210, place: null, members: ['Семёнов'],
    })
  })

  it('targets the correct roster member and junior board, not the global athlete profile', () => {
    const format = cloneFormat(BOOR_INDIVIDUAL_TEAM_FORMAT)
    format.participants.juniors.separateStandings = true
    format.standings.juniors = true
    const data = fixture([weigh('B', 1, 210), weigh('B', 2, 80)], format)
    const board = standings(data, 'junior')
    expect(board.rows).toHaveLength(1)
    const row = board.rows[0]
    expect(detailLink('t', row.entryId, row.memberId, true)).toBe('/live/t/t/team/B?member=memberB&junior=1')
    expect(row.weight).toBe(290)
    expect(matchesName(' семенов ', 'Команда А', 'Семёнов')).toBe(true)
  })

  it('does not promote a default map center as a usable venue', () => {
    const { tournament } = fixture([])
    expect(hasMap({ ...tournament, venue_map: EMPTY_VENUE_MAP })).toBe(false)
    expect(hasMap({ ...tournament, venue_map: {
      ...EMPTY_VENUE_MAP, meetingPoint: { lat: 53.9, lng: 27.5 },
    } })).toBe(true)
  })
})
