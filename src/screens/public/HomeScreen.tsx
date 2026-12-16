import { Button, Stack, Text, Title } from '@mantine/core'
import { Link } from 'react-router-dom'
import { EmptyState, SectionTitle } from '../../ui'
import { DiscoveryCard, DiscoveryError } from './DiscoveryList'
import { useDiscovery } from './useDiscovery'
import { InstallAppGuide } from './InstallAppGuide'

export function HomeScreen() {
  const { rows, loading, error, retry } = useDiscovery()
  const [main, ...rest] = rows
  const nearby = rest.filter(row => row.group === 'upcoming' || row.group === 'live').slice(0, 3)
  const recent = rest.filter(row => row.group === 'results').slice(0, 3)

  return (
    <div className="pc-page">
      <Stack gap="lg">
        <Title order={1} className="pc-display" fz="1.75rem" lh={1.1}>Рыболовные турниры</Title>
        {loading && <Text role="status" c="dimmed">Загружаем турниры…</Text>}
        {error && <DiscoveryError retry={retry} partial={!!main} />}
        {!loading && !error && !main && <EmptyState title="Турниров пока нет" description="Здесь появятся опубликованные соревнования." />}
        {main && <DiscoveryCard row={main} featured />}
        <Button component={Link} to="/tournament" size="md" variant="light">Все турниры</Button>
        {nearby.length > 0 && (
          <Stack gap="xs">
            <SectionTitle>{nearby.some(row => row.group === 'live') ? 'Ещё турниры' : 'Ближайшие турниры'}</SectionTitle>
            {nearby.map(row => <DiscoveryCard key={row.tournament.id} row={row} />)}
          </Stack>
        )}
        {recent.length > 0 && (
          <Stack gap="xs">
            <SectionTitle>{main.group === 'results' ? 'Другие результаты' : 'Последние результаты'}</SectionTitle>
            {recent.map(row => <DiscoveryCard key={row.tournament.id} row={row} />)}
          </Stack>
        )}
        <InstallAppGuide />
      </Stack>
    </div>
  )
}
