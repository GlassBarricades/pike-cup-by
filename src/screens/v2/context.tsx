import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { Button, Stack, Text } from '@mantine/core'
import { Link, Outlet, useMatch, useParams } from 'react-router-dom'
import { getFormat, isAthleteCatch, usesAthleteDraw } from '../../features/tournament/formats'
import { computeResults, type TournamentResults } from '../../features/tournament/formats/results'
import {
  useAthleteDraws,
  useCatches,
  useEntries,
  useMiniTours,
  useSegments,
  useTournament,
} from '../../features/tournament/hooks'
import type {
  AthleteDraw,
  CatchRow,
  MiniTour,
  ScheduleSegment,
  Tournament,
  TournamentEntry,
} from '../../features/tournament/types'

export type V2TournamentValue = {
  tournament: Tournament
  entries: TournamentEntry[]
  catches: CatchRow[]
  miniTours: MiniTour[]
  segments: ScheduleSegment[]
  draws: AthleteDraw[]
  results: TournamentResults
  refresh: () => void
  refreshing: boolean
  refreshFailed: boolean
  catchesUpdatedAt: number
}

const V2TournamentContext = createContext<V2TournamentValue | null>(null)

export function useV2Tournament() {
  const value = useContext(V2TournamentContext)
  if (!value) throw new Error('Обзор турнира открыт вне макета')
  return value
}

const noDraws: AthleteDraw[] = []
const noEntries: TournamentEntry[] = []
const noCatches: CatchRow[] = []
const noMiniTours: MiniTour[] = []

export function V2TournamentProvider({ children }: { children: ReactNode }) {
  const { tournamentId } = useParams()
  const tournamentQuery = useTournament(tournamentId)
  const tournament = tournamentQuery.data?.status === 'draft' ? null : tournamentQuery.data
  const id = tournament?.id
  // About (including legacy links), map and the stage redirect need no scoring requests.
  const match = useMatch('/live/t/:tournamentId/:view/*')
  const view = match?.params.view
  const scores = Boolean(view && !['about', 'schedule', 'map', 'teams'].includes(view))
  const scoreId = scores ? id : undefined
  const needsEntries = scores || view === 'teams'
  const format = tournament ? getFormat(tournament) : null
  const needsDraws = scores && format ? usesAthleteDraw(format) || isAthleteCatch(format) : false
  const entriesQuery = useEntries(needsEntries ? id : undefined)
  const catchesQuery = useCatches(scoreId)
  const miniQuery = useMiniTours(scoreId)
  const segmentsQuery = useSegments(id)
  const drawsQuery = useAthleteDraws(needsDraws ? id : undefined)
  const entries = needsEntries ? entriesQuery.data : noEntries
  const catches = scores ? catchesQuery.data : noCatches
  const miniTours = scores ? miniQuery.data : noMiniTours
  const segments = segmentsQuery.data
  const draws = needsDraws ? drawsQuery.data : noDraws
  const results = useMemo(() => {
    if (!tournament || !entries || !catches || !miniTours || !draws) return null
    return computeResults({ tournament, entries, catches, miniTours, draws })
  }, [tournament, entries, catches, miniTours, draws])

  const active = [
    tournamentQuery,
    ...(id ? [segmentsQuery] : []),
    ...(id && needsEntries ? [entriesQuery] : []),
    ...(scoreId ? [catchesQuery, miniQuery] : []),
    ...(scoreId && needsDraws ? [drawsQuery] : []),
  ]
  const refresh = () => active.forEach((q) => void q.refetch({ cancelRefetch: false }))
  const refreshFailed = active.some((q) => q.isError || q.isPaused)
  const refreshing = active.some((q) => q.isFetching)

  if (!tournament || !entries || !catches || !miniTours || !segments || !draws || !results) {
    if (!refreshFailed && active.some((q) => q.isLoading)) {
      return <Text role="status" c="dimmed">Загрузка турнира…</Text>
    }
    return (
      <Stack align="start">
        <Text role="alert">{refreshFailed ? 'Не удалось загрузить данные турнира' : 'Турнир не найден'}</Text>
        {refreshFailed && <Button onClick={refresh} loading={refreshing}>Повторить</Button>}
        <Link to="/tournament">Все турниры</Link>
      </Stack>
    )
  }

  return (
    <V2TournamentContext.Provider
      value={{
        tournament, entries, catches, miniTours, segments, draws, results,
        refresh, refreshing, refreshFailed, catchesUpdatedAt: scores ? catchesQuery.dataUpdatedAt : 0,
      }}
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
