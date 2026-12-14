import { Stack, Text } from '@mantine/core'
import { Navigate } from 'react-router-dom'
import { useStaffTournament } from '../../features/tournament/StaffTournamentContext'

export function HqScreen() {
  const { selected, loading } = useStaffTournament()
  if (loading) return <Text size="sm" c="dimmed">Загрузка турнира…</Text>
  if (!selected) return <Navigate to="/staff" replace />
  return (
    <Stack gap="xs">
      <Text fw={700}>Подготовка турнира</Text>
      <Text size="sm" c="dimmed">Проверьте формат, добавьте участников и внесите результаты.</Text>
    </Stack>
  )
}
