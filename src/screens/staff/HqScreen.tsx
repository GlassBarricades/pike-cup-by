import { Button, Group, Stack, Text } from '@mantine/core'
import { IconCheck, IconChevronRight, IconX } from '@tabler/icons-react'
import { Link, Navigate } from 'react-router-dom'
import { getFormat } from '../../features/tournament/formats'
import { useSegments } from '../../features/tournament/hooks'
import { fishingScheduleReady } from '../../features/tournament/scheduleEdit'
import { useStaffTournament } from '../../features/tournament/StaffTournamentContext'
import { Panel, SectionTitle } from '../../ui'

export function HqScreen() {
  const { selected, loading } = useStaffTournament()
  const segments = useSegments(selected?.id)

  if (loading || (selected && segments.isPending)) {
    return <Text size="sm" c="dimmed">Загрузка подготовки…</Text>
  }
  if (!selected) return <Navigate to="/staff" replace />

  const steps = [
    { title: 'Основное', to: '/staff/tournament?tab=card', ready: Boolean(selected.name.trim() && selected.event_date && selected.location.trim()) },
    { title: 'Формат', to: '/staff/tournament?tab=format', ready: Boolean(selected.format) },
    { title: 'Расписание', to: '/staff/tournament?tab=schedule', ready: fishingScheduleReady(segments.data ?? [], getFormat(selected)) },
  ]
  const nextStep = steps.find((step) => !step.ready)

  return (
    <Stack gap="sm">
      <SectionTitle>Настройки турнира</SectionTitle>
      {nextStep && <Text size="sm" c="dimmed">Дальше: {nextStep.title.toLocaleLowerCase('ru')}</Text>}
      <Panel p="sm">
        <Stack gap={4}>
          {steps.map(({ title, to, ready }) => {
            const Icon = ready ? IconCheck : IconX

            return (
              <Button key={title} variant="default" justify="space-between" rightSection={<IconChevronRight size={16} aria-hidden="true" />} component={Link} to={`${to}&tournament=${selected.id}`} px="xs" mih={44} aria-label={`${title}: ${ready ? 'готово' : 'не готово'}`}>
                <Group gap="sm" wrap="nowrap">
                  <Icon size={18} color={ready ? 'var(--mantine-color-green-6)' : 'var(--pc-muted)'} aria-hidden="true" />
                  <Text size="sm">{title}</Text>
                </Group>
              </Button>
            )
          })}
        </Stack>
      </Panel>
    </Stack>
  )
}
