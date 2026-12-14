import { Select, Stack, Text } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { updateEntryZone } from '../../features/tournament/api'
import { tournamentKeys, useEntries } from '../../features/tournament/hooks'
import { type Tournament, type ZoneCode, entryListTitle } from '../../features/tournament/types'
import { useTournamentDayClosed } from '../../features/tournament/useTournamentDayClosed'
import { getFormat, legacyDrawMode } from '../../features/tournament/formats'
import { useStaffTournament } from '../../features/tournament/StaffTournamentContext'
import { EmptyState } from '../../ui'
import { AthleteDrawScreen } from './AthleteDrawScreen'
import { DrawScreen } from './DrawScreen'

export function DrawRouter() {
  const { selected: tournament, loading } = useStaffTournament()
  if (loading) return null
  if (!tournament) {
    return <EmptyState title="Нет турнира" description="Выберите турнир сверху." />
  }
  const format = getFormat(tournament)
  const drawMode = legacyDrawMode(format)
  if (format.draw.method === 'manual' && format.draw.level === 'entry' && format.draw.zonesOnly) {
    return <EntryZones tournament={tournament} />
  }
  if (drawMode === 'per_athlete_sectors') return <AthleteDrawScreen />
  if (drawMode === 'none') {
    return <EmptyState title="Жеребьёвка не используется" description="В формате турнира жеребьёвка отключена." />
  }
  return <DrawScreen />
}

function EntryZones({ tournament }: { tournament: Tournament }) {
  const entries = useEntries(tournament.id)
  const closed = useTournamentDayClosed()
  const client = useQueryClient()
  const assign = useMutation({
    mutationFn: ({ id, zone }: { id: string; zone: ZoneCode }) => updateEntryZone(id, zone),
    onSuccess: () => client.invalidateQueries({ queryKey: tournamentKeys.entries(tournament.id) }),
  })
  return (
    <Stack gap="sm">
      <Text fw={700}>Зоны команд</Text>
      {entries.data?.map((entry) => (
        <Select key={entry.id} label={entryListTitle(entry)} placeholder="Выберите зону"
          data={['A', 'B']} value={entry.start_zone} allowDeselect={false}
          disabled={assign.isPending || (closed && tournament.status !== 'draft')}
          onChange={(zone) => { if (zone === 'A' || zone === 'B') assign.mutate({ id: entry.id, zone }) }} />
      ))}
      {assign.isError && <Text c="red">{assign.error.message}</Text>}
    </Stack>
  )
}
