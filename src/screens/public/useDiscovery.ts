import { useMemo } from 'react'
import { useSegmentsForTournaments, useTournaments } from '../../features/tournament/hooks'
import { useNow } from '../../features/tournament/useNow'
import { discoveryRows } from './discovery'

export function useDiscovery(leagueId?: string, enabled = true) {
  const source = useTournaments(leagueId ? { leagueId } : undefined, enabled)
  const ids = useMemo(() => (source.data ?? [])
    .filter(t => t.status !== 'draft' && t.status !== 'finished')
    .map(t => t.id), [source.data])
  const schedule = useSegmentsForTournaments(ids)
  const now = useNow(30_000)
  const rows = useMemo(() => discoveryRows(source.data ?? [], schedule.data ?? [], now), [source.data, schedule.data, now])
  const error = source.isError || schedule.isError
  return {
    rows,
    loading: source.isLoading,
    resolving: ids.length > 0 && schedule.isLoading,
    error,
    retry: () => {
      if (source.isError) void source.refetch()
      if (schedule.isError) void schedule.refetch()
    },
  }
}
