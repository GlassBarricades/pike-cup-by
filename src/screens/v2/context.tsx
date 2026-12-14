import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { Text } from '@mantine/core'
import { Navigate, Outlet, useParams } from 'react-router-dom'
import { useCheerSync } from '../../features/tournament/cheer'
import { getFormat, isAthleteCatch, usesAthleteDraw, usesZones } from '../../features/tournament/formats'
import { computeResults, type TournamentResults } from '../../features/tournament/formats/results'
import {
  useAthleteDraws,
  useCatches,
  useEntries,
  useMiniTours,
  useSegments,
  useTournament,
  useTourProtocol,
} from '../../features/tournament/hooks'
import {
  buildIndividualRace,
  buildRace,
  projectStory,
  type DayStory,
  type RaceData,
} from '../../features/tournament/spectator'
import type {
  AthleteDraw,
  CatchRow,
  MiniTour,
  ScheduleSegment,
  Tournament,
  TournamentEntry,
  TourProtocolResult,
} from '../../features/tournament/types'
import { useNow } from '../../features/tournament/useNow'

export type V2TournamentValue = {
  tournament: Tournament
  entries: TournamentEntry[]
  catches: CatchRow[]
  miniTours: MiniTour[]
  segments: ScheduleSegment[]
  draws: AthleteDraw[]
  protocol: TourProtocolResult[]
  results: TournamentResults
  race: RaceData
  story: DayStory
}

const V2TournamentContext = createContext<V2TournamentValue | null>(null)

export function useV2Tournament() {
  const value = useContext(V2TournamentContext)
  if (!value) throw new Error('Обзор турнира открыт вне макета')
  return value
}

export function V2TournamentProvider({ children }: { children: ReactNode }) {
  const { tournamentId } = useParams()
  const tournamentQuery = useTournament(tournamentId)
  const id = tournamentQuery.data?.id
  const format = tournamentQuery.data ? getFormat(tournamentQuery.data) : null
  const zoneless = format != null && !usesZones(format)
  const needsDraws = format != null && !zoneless && (usesAthleteDraw(format) || isAthleteCatch(format))
  const entriesQuery = useEntries(id)
  const catchesQuery = useCatches(id)
  const protocolQuery = useTourProtocol(id)
  const protocol = protocolQuery.data ?? []
  const miniQuery = useMiniTours(id)
  const segmentsQuery = useSegments(id)
  const drawsQuery = useAthleteDraws(needsDraws ? id : undefined)
  useCheerSync(id)
  const now = useNow(5_000)
  const tournament = tournamentQuery.data
  const entries = entriesQuery.data ?? []
  const catches = catchesQuery.data ?? []
  const miniTours = miniQuery.data ?? []
  const segments = segmentsQuery.data ?? []
  const draws = drawsQuery.data ?? []

  const results = useMemo(() => {
    if (!tournament || zoneless) return null
    return computeResults({ tournament, entries, catches, miniTours, draws, protocol })
  }, [tournament, entries, catches, miniTours, draws, protocol, zoneless])

  const race = useMemo(() => {
    if (!tournament || !format || zoneless) return null
    if (isAthleteCatch(format)) {
      return buildIndividualRace(format, tournament, entries, catches, miniTours, segments, draws)
    }
    return buildRace(tournament, entries, catches, miniTours, segments)
  }, [tournament, format, entries, catches, miniTours, segments, draws, zoneless])

  const story = useMemo(
    () =>
      tournament && race
        ? projectStory(race, tournament, entries, catches, miniTours, segments, now, draws)
        : null,
    [tournament, race, entries, catches, miniTours, segments, now, draws],
  )

  if (protocolQuery.isError) return <Text c="red">Не удалось загрузить итоги туров.</Text>

  if (tournament && zoneless) {
    return <Navigate to={`/tournament/${tournament.id}?tab=results`} replace />
  }

  if (
    tournamentQuery.isLoading ||
    (id &&
      (entriesQuery.isLoading ||
        catchesQuery.isLoading ||
        protocolQuery.isLoading ||
        miniQuery.isLoading ||
        segmentsQuery.isLoading ||
        (needsDraws && drawsQuery.isLoading)))
  ) {
    return <Text c="dimmed">Загрузка…</Text>
  }
  if (!tournament || !results || !race || !story) return <Text>Турнир не найден</Text>

  return (
    <V2TournamentContext.Provider
      value={{ tournament, entries, catches, miniTours, segments, draws, protocol, results, race, story }}
    >
      {children}
    </V2TournamentContext.Provider>
  )
}

export function V2TournamentOutlet() {
  return (
    <V2TournamentProvider>
      <Outlet />
    </V2TournamentProvider>
  )
}
