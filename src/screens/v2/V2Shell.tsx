import { Text } from '@mantine/core'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { DiscoveryError } from '../public/DiscoveryList'
import { useDiscovery } from '../public/useDiscovery'

export function V2Shell() {
  return (
    <div className="pc-page pc-page--wide">
      <Outlet />
    </div>
  )
}

// Legacy /live links still open a current event, never a second tournament catalogue.
export function V2Home() {
  const { rows, loading, resolving, error, retry } = useDiscovery()
  const { search, hash } = useLocation()
  if (loading || resolving) return <Text c="dimmed" role="status">Ищем текущий турнир…</Text>
  if (error && !rows.length) return <DiscoveryError retry={retry} partial={false} />
  const current = rows.find(row => row.stage === 'live')
  const pathname = current ? `/live/t/${current.tournament.id}/table` : '/tournament'
  return <Navigate to={{ pathname, search, hash }} replace />
}
