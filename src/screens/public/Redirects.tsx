import { Anchor, Button, Stack, Text } from '@mantine/core'
import { Link, Navigate, useLocation, useParams } from 'react-router-dom'
import { useDiscovery } from './useDiscovery'
import { useV2Tournament } from '../v2/context'
import { getDiscoveryStage } from './discovery'
import { defaultSpectatorTab, legacySpectatorTarget } from './spectatorRoutes'

type LegacySection = Parameters<typeof legacySpectatorTarget>[0]['section']

export function RedirectLegacyTournament({ section }: { section?: LegacySection }) {
  const { tournamentId, entryId } = useParams()
  const { search, hash } = useLocation()
  return <Navigate to={legacySpectatorTarget({ tournamentId, entryId, section, search, hash })} replace />
}

export function RedirectToCurrent({ section }: { section: LegacySection }) {
  const query = useDiscovery()
  const { search, hash } = useLocation()
  if (query.loading || query.resolving) return <div className="pc-page"><Text role="status">Загружаем турнир…</Text></div>
  if (query.error && !query.rows.length) return (
    <Stack className="pc-page" align="flex-start">
      <Text role="alert">Не удалось загрузить турнир.</Text>
      <Button onClick={query.retry}>Повторить</Button>
      <Anchor component={Link} to="/tournament">Все турниры</Anchor>
    </Stack>
  )
  const choice = query.rows.find((row) => row.group === 'live') ??
    (section === 'results' ? query.rows.find((row) => row.group === 'results') : null) ??
    query.rows[0]
  const tournamentId = choice?.tournament.id
  return <Navigate to={legacySpectatorTarget({ tournamentId, section, search, hash })} replace />
}

export function SpectatorTournamentIndex() {
  const { tournament, segments } = useV2Tournament()
  const { search, hash } = useLocation()
  const stage = getDiscoveryStage(tournament, segments, new Date())
  return <Navigate to={`${defaultSpectatorTab(stage)}${search}${hash}`} replace />
}
