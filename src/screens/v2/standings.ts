import {
  getFormat,
  hasIndividualStandings,
  hasJuniorStandings,
  hasTeamStandings,
  scoringCatches,
  tourNumbers,
  zoneCodes,
  zoneFor,
  type TournamentFormat,
} from '../../features/tournament/formats'
import type { TournamentResults, TourResult } from '../../features/tournament/formats/results'
import { isPlaceSumOpenForStart, startGroupToursOpened, toursWithCatches } from '../../features/tournament/spectator'
import type { Tournament } from '../../features/tournament/types'
import type { V2TournamentValue } from './context'

export type BoardScope = 'team' | 'personal' | 'junior'

export function boards(format: TournamentFormat, results: TournamentResults) {
  const available: { value: BoardScope; label: string }[] = []
  if (hasTeamStandings(format)) available.push({ value: 'team', label: 'Команды' })
  if (results.engine === 'individual') {
    if (hasIndividualStandings(format)) available.push({ value: 'personal', label: 'Личный' })
    if (hasJuniorStandings(format)) available.push({ value: 'junior', label: 'Юниоры' })
  }
  return available
}

export function detailLink(id: string, entryId: string, memberId?: string | null, junior = false, from?: 'matrix' | 'about' | 'feed') {
  const base = '/live/t/' + id + '/team/' + entryId
  const params = new URLSearchParams()
  if (memberId) params.set('member', memberId)
  if (from) params.set('from', from)
  if (junior) params.set('junior', '1')
  return params.size ? base + '?' + params : base
}

export function matchesName(query: string, ...names: string[]) {
  const normalize = (text: string) => text.toLocaleLowerCase('ru').replaceAll('ё', 'е')
  return normalize(names.join(' ')).includes(normalize(query.trim()))
}

export function hasMap(tournament: Tournament) {
  const map = tournament.venue_map
  return Boolean(map?.meetingPoint || map?.zones.length)
}

export type BoardRow = {
  entryId: string
  memberId?: string
  name: string
  team?: string
  members: string[]
  place: number | null
  sum: number | null
  weight: number
  tours: TourResult[]
}

// Use the same calculated places as the protocol. Search and zone filters never renumber a row.
export function standings(
  { tournament, results, catches, miniTours, entries }: Pick<V2TournamentValue, 'tournament' | 'results' | 'catches' | 'miniTours' | 'entries'>,
  scope: BoardScope,
) {
  const format = getFormat(tournament)
  const counted = scoringCatches(format, catches)
  const numbers = tourNumbers(format)
  const zones = zoneCodes(format)
  const weighed = toursWithCatches(counted, miniTours)
  const opened = startGroupToursOpened(entries, counted, miniTours)
  const finished = tournament.status === 'finished'
  const started = numbers.some((n) => weighed.has(n))
  const complete = started && (finished || numbers.every((n) => weighed.has(n)))

  let rows: BoardRow[]
  if (results.engine === 'pikecup') {
    rows = results.teams.map((row) => {
      const show = complete && (finished || numbers.length === 1 || !zones.length ||
        isPlaceSumOpenForStart(row.startZone, opened))
      // The entry engine exposes zone A/B rather than per-tour totals.
      const tours = numbers.slice(0, 2).map((tour, index) => {
        const zone = zones.length ? zoneFor(format, row.startZone, tour) : null
        const first = row.startZone === 'B' ? index === 1 : index === 0
        return {
          tour, zone,
          weight: first ? row.zoneAWeight : row.zoneBWeight,
          place: first ? row.zoneAPlace : row.zoneBPlace,
        }
      })
      return {
        entryId: row.entryId,
        name: row.teamName,
        members: row.rosterNames,
        place: show ? row.finalPlace : null,
        sum: show ? row.placeSum : null,
        weight: row.totalWeight,
        tours,
      }
    })
  } else {
    const source = scope === 'team' ? results.teams : scope === 'junior' ? results.juniors : results.athletes
    rows = source.map((row) => ({
      entryId: row.entryId,
      memberId: 'rosterMemberId' in row ? row.rosterMemberId : undefined,
      name: 'athleteName' in row ? row.athleteName : row.teamName,
      team: 'solo' in row && !row.solo ? row.teamName : undefined,
      members: 'athleteNames' in row ? row.athleteNames : [],
      place: complete ? row.finalPlace : null,
      sum: complete ? row.placeSum : null,
      weight: row.totalWeight,
      tours: row.tours,
    }))
  }
  return { rows, started, weighed, showPlaces: rows.some((row) => row.place != null) }
}
