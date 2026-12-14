import { Button, Group, Stack, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import { useAuth } from '../../features/auth/AuthProvider'
import { canManageTournament } from '../../features/auth/permissions'
import { formatTournamentDate } from '../../features/tournament/date'
import { useMyZoneAssignments } from '../../features/tournament/hooks'
import { useStaffTournament } from '../../features/tournament/StaffTournamentContext'
import { EmptyState, PageHero, SurfaceCard } from '../../ui'

export function StaffTournamentsScreen() {
  const { user, role } = useAuth()
  const isOrganizer = canManageTournament(role)
  const { tournaments, loading } = useStaffTournament()
  const assignments = useMyZoneAssignments(isOrganizer ? undefined : user?.id)
  const rows = isOrganizer
    ? tournaments.map((tournament) => ({ tournament, zone: null }))
    : (assignments.data ?? []).map(({ tournament, zone }) => ({ tournament, zone }))

  return (
    <Stack gap="md">
      <PageHero
        title="Турниры"
        mb={0}
        actions={isOrganizer && (
          <Group gap="xs">
            <Button component={Link} to="/staff/presets" variant="default">Пресеты</Button>
            <Button component={Link} to="/staff/tournament?create=1" color="signal">Создать турнир</Button>
          </Group>
        )}
      />

      {(isOrganizer ? loading : assignments.isPending) ? (
        <Text size="sm" c="dimmed">Загрузка турниров…</Text>
      ) : rows.length === 0 ? (
        <EmptyState
          title={isOrganizer ? 'Пока нет турниров' : 'Нет назначений на турниры'}
          description={isOrganizer
            ? 'Создайте первый турнир, чтобы начать настройку.'
            : 'Здесь появятся турниры, на которые вас назначит организатор.'}
        />
      ) : (
        rows.map(({ tournament, zone }) => (
          <SurfaceCard
            key={`${tournament.id}:${zone ?? ''}`}
            to={`/staff/${isOrganizer ? (tournament.status === 'finished' ? 'catches' : 'tournament') : 'console'}?tournament=${tournament.id}`}
            title={tournament.name}
            status={tournament.status}
            lines={[[formatTournamentDate(tournament.event_date), tournament.location, zone ? `зона ${zone}` : (isOrganizer ? null : 'весь турнир')]
              .filter(Boolean).join(' · ')]}
          />
        ))
      )}
    </Stack>
  )
}
