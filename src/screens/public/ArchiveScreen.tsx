import { Button, Group, Select, Stack, Text, TextInput } from '@mantine/core'
import { IconSearch } from '@tabler/icons-react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../features/auth/AuthProvider'
import { canManageTournament } from '../../features/auth/permissions'
import { useLeagues } from '../../features/tournament/hooks'
import { EmptyState, PageHeader } from '../../ui'
import { DiscoveryCard, DiscoveryError } from './DiscoveryList'
import { useDiscovery } from './useDiscovery'
import { filterDiscovery } from './discovery'

export function ArchiveScreen() {
  const { rows, loading, error, retry } = useDiscovery()
  const { data: leagues = [], isError: leagueError, refetch } = useLeagues(false)
  const { role } = useAuth()
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const year = params.get('year') ?? ''
  const series = params.get('series') ?? ''
  const filtered = filterDiscovery(rows, leagues, { q, year, series })
  const years = [...new Set(rows.map(({ tournament }) => tournament.event_date.slice(0, 4)))].sort().reverse()
  const names = new Map(leagues.map(l => [l.id, l.name]))

  function update(key: string, value: string | null) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  return (
    <div className="pc-page">
      <Stack gap="md">
        <PageHeader title="Турниры" order={1} rightSection={
          canManageTournament(role) && (
            <Button component={Link} to="/staff/tournament?create=1" variant="outline" size="sm">Создать</Button>
          )
        } />
        <Stack gap="xs">
          <TextInput type="search" aria-label="Поиск турнира" placeholder="Турнир, водоём или лига"
            leftSection={<IconSearch size={18} />} value={q} onChange={e => update('q', e.currentTarget.value)} />
          <Group gap="xs" wrap="nowrap">
            <Select aria-label="Год" placeholder="Все годы" value={year || null} data={years}
              style={{ width: '38%', minWidth: 0 }} clearable onChange={v => update('year', v)} />
            <Select aria-label="Лига или фестивали" placeholder="Лиги и фестивали" clearable value={series || null}
              style={{ flex: 1, minWidth: 0 }} onChange={v => update('series', v)}
              data={[{ value: 'festivals', label: 'Фестивали' }, ...leagues.map(l => ({ value: l.id, label: l.name }))]} />
          </Group>
          <Group justify="space-between" gap={4}>
            <Button component={Link} to="/leagues" variant="subtle" color="gray" size="sm">Все лиги</Button>
            {(q || year || series) && <Button variant="subtle" size="sm" onClick={() => setParams({}, { replace: true })}>Сбросить</Button>}
          </Group>
        </Stack>
        {loading && <Text role="status" c="dimmed">Загружаем турниры…</Text>}
        {error && <DiscoveryError retry={retry} partial={rows.length > 0} />}
        {leagueError && <Group gap="xs">
          <Text size="sm">Не удалось загрузить названия лиг.</Text>
          <Button size="sm" variant="light" onClick={() => void refetch()}>Повторить</Button>
        </Group>}
        {!loading && !error && filtered.length === 0 && (
          <EmptyState title={rows.length === 0 ? 'Турниров пока нет' : 'Турниры не найдены'}
            description={rows.length === 0 ? 'Здесь появятся опубликованные соревнования.' : 'Измените запрос или сбросьте фильтры.'} />
        )}
        <Stack gap="xs">
          {filtered.map(row => <DiscoveryCard key={row.tournament.id} row={row} league={names.get(row.tournament.league_id ?? '')} />)}
        </Stack>
      </Stack>
    </div>
  )
}
