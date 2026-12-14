import { Anchor, Stack, Text } from '@mantine/core'
import { Link, useParams } from 'react-router-dom'
import {
  useCatches,
  useEntries,
  useMiniTours,
  useSegments,
  useTournament,
} from '../../features/tournament/hooks'
import { TournamentView } from './TournamentView'

export function EventScreen() {
  const { tournamentId } = useParams()
  const { data: tournament, isLoading } = useTournament(tournamentId)
  const entries = useEntries(tournament?.id)
  const catches = useCatches(tournament?.id)
  const miniTours = useMiniTours(tournament?.id)
  const segments = useSegments(tournament?.id)
  const queries = [entries, catches, miniTours, segments]
  if (tournament && queries.some((query) => query.isError)) {
    return <Text p="md" c="red">Не удалось загрузить данные турнира.</Text>
  }

  if (isLoading || (tournament && queries.some((query) => query.isPending))) {
    return (
      <div className="pc-page">
        <Text c="dimmed">Загрузка…</Text>
      </div>
    )
  }

  if (!tournament) {
    return (
      <div className="pc-page">
        <Stack gap="sm">
          <Text>Турнир не найден</Text>
          <Anchor component={Link} to="/tournament" c="signal">
            К турнирам
          </Anchor>
        </Stack>
      </div>
    )
  }

  return (
    <div className="pc-page pc-page--wide">
      <TournamentView
        tournament={tournament}
        entries={entries.data ?? []}
        catches={catches.data ?? []}
        miniTours={miniTours.data ?? []}
        segments={segments.data ?? []}
        showBack
      />
    </div>
  )
}
