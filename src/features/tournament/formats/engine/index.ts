import { isAthleteCatch, scoringCatches, usesUniversalScoring, zeroPlacePlusOne } from '../capabilities'
import { computeEntryResults, computeIndividualResults, type IndividualResults } from '../individual/scoring'
import { computeStandings, type StandingRow } from '../pikecup/scoring'
import type { TournamentFormat } from '../types'
import type { TourProtocolResult, AthleteDraw, CatchRow, MiniTour, TournamentEntry } from '../../types'

export type UnifiedResults = {
  catchUnit: 'entry' | 'athlete'
  /** Legacy engine tag for UI still branching on results.engine */
  engine: 'pikecup' | 'individual'
  teams: StandingRow[] | IndividualResults['teams']
  athletes: IndividualResults['athletes']
  juniors: IndividualResults['juniors']
}

export function computeTournamentResults(input: {
  format: TournamentFormat
  entries: TournamentEntry[]
  catches: CatchRow[]
  miniTours: MiniTour[]
  protocol?: TourProtocolResult[]
  draws?: AthleteDraw[]
}): UnifiedResults {
  const { format } = input
  const catches = scoringCatches(format, input.catches)

  if (isAthleteCatch(format) || usesUniversalScoring(format)) {
    const results = isAthleteCatch(format)
      ? computeIndividualResults(format, input.entries, catches, input.miniTours, input.draws ?? [], input.protocol)
      : computeEntryResults(format, input.entries, catches, input.miniTours, input.protocol)
    return { ...results, catchUnit: format.participants.catchUnit, engine: 'individual' }
  }

  const teams = computeStandings(input.entries, catches, input.miniTours, {
    zeroPlaceIsGroupSizePlusOne: zeroPlacePlusOne(format),
  }, input.protocol)
  return {
    catchUnit: 'entry',
    engine: 'pikecup',
    teams,
    athletes: [],
    juniors: [],
  }
}

/** Team standing row shape usable for season / team history (entry catch or mapped). */
export type TeamHistoryStanding = {
  entryId: string
  finalPlace: number
  placeSum: number
  totalWeight: number
}

export function teamHistoryFromResults(results: UnifiedResults): TeamHistoryStanding[] {
  return results.teams.map((row) => ({
    entryId: row.entryId,
    finalPlace: row.finalPlace,
    placeSum: row.placeSum,
    totalWeight: row.totalWeight,
  }))
}
