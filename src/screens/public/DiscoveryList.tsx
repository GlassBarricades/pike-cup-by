import { Button, Group, Stack, Text, UnstyledButton } from '@mantine/core'
import { IconChevronRight } from '@tabler/icons-react'
import { Link } from 'react-router-dom'
import { formatTournamentDate } from '../../features/tournament/date'
import { EmptyState } from '../../ui'
import type { DiscoveryRow } from './discovery'

export function DiscoveryError({ retry, partial }: { retry: () => void; partial: boolean }) {
  return (
    <EmptyState
      title={partial ? 'Не все данные обновились' : 'Не удалось загрузить турниры'}
      description={partial ? 'Проверьте время начала в карточке турнира.' : 'Проверьте соединение и попробуйте ещё раз.'}
      action={<Button variant="light" onClick={retry}>Повторить</Button>}
    />
  )
}

const captions = { live: 'Идёт сейчас', upcoming: 'Предстоит', results: 'Результаты', undated: 'О турнире' }

export function DiscoveryCard({ row, featured = false, league }: { row: DiscoveryRow; featured?: boolean; league?: string }) {
  const { tournament, group } = row
  const label = group === 'live' && tournament.schedule_paused_at ? 'Пауза' : captions[group]
  const scope = tournament.league_id ? league : 'Фестиваль'
  return (
    <UnstyledButton
      component={Link}
      to={`/live/t/${tournament.id}`}
      p={featured ? 'lg' : 'md'}
      style={{
        display: 'block', width: '100%', background: 'var(--pc-panel)',
        border: '1px solid var(--pc-line)', borderRadius: 'var(--pc-radius)',
        ...(featured ? { borderLeft: '4px solid var(--pc-signal)' } : {}),
      }}
    >
      <Group justify="space-between" wrap="nowrap" gap="sm">
        <Stack gap={4} style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
          <Text size="sm" fw={700} c={group === 'live' ? 'var(--pc-signal)' : 'var(--pc-muted)'}>
            {label}{scope && ' · ' + scope}
          </Text>
          <Text fw={700} size={featured ? 'xl' : 'md'} lh={1.2}>{tournament.name}</Text>
          <Text size="sm" c="var(--pc-muted)">
            {[formatTournamentDate(tournament.event_date), tournament.location].filter(Boolean).join(' · ')}
          </Text>
          {featured && (
            <Text size="sm" fw={700} mt="xs">
              {group === 'live' ? 'Открыть таблицу' : group === 'results' ? 'Смотреть результаты' : 'О турнире и расписание'}
            </Text>
          )}
        </Stack>
        <IconChevronRight size={20} aria-hidden="true" style={{ flexShrink: 0 }} />
      </Group>
    </UnstyledButton>
  )
}
