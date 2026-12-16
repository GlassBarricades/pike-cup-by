import { Button, Select, Stack, Text } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../../features/auth/AuthProvider'
import { canManageTournament } from '../../features/auth/permissions'
import { useFormatPresets } from '../../features/formatPresets'
import { updateLeague } from '../../features/tournament/api'
import { LEAGUE_KIND_LABEL, regionLabel } from '../../features/tournament/leagueLabels'
import { invalidateTournamentLists, tournamentKeys, useLeagueBySlug } from '../../features/tournament/hooks'
import type { League } from '../../features/tournament/types'
import { EmptyState, PageHeader, Panel, SectionTitle } from '../../ui'
import { DiscoveryCard, DiscoveryError } from './DiscoveryList'
import { useDiscovery } from './useDiscovery'

export function LeagueDetailScreen() {
  const { slug } = useParams()
  const source = useLeagueBySlug(slug)
  const league = source.data
  const { rows, loading, error, retry } = useDiscovery(league?.id, !!league)
  const { role } = useAuth()
  const canManage = canManageTournament(role)

  if (source.isLoading) return <div className="pc-page"><Text role="status" c="dimmed">Загружаем лигу…</Text></div>
  if (!league) {
    return (
      <div className="pc-page">
        {source.isError ? (
          <EmptyState title="Не удалось загрузить лигу" description="Проверьте соединение и попробуйте ещё раз."
            action={<Button variant="light" onClick={() => void source.refetch()}>Повторить</Button>} />
        ) : (
          <EmptyState title="Лига не найдена" description="Проверьте ссылку или вернитесь к списку лиг."
            action={<Button component={Link} to="/leagues">К лигам</Button>} />
        )}
      </div>
    )
  }

  return (
    <div className="pc-page">
      <Stack gap="md">
        <Button component={Link} to="/leagues" variant="subtle" color="gray" style={{ alignSelf: 'flex-start' }}>← Все лиги</Button>
        <PageHeader title={league.name} order={1} rightSection={
          canManage && (
            <Button component={Link} to="/staff/tournament?create=1" variant="outline" size="sm">Создать этап</Button>
          )
        } />
        <Text size="sm" c="dimmed">
          {[LEAGUE_KIND_LABEL[league.kind], regionLabel(league.region_code), league.description].filter(Boolean).join(' · ')}
        </Text>
        {canManage && <LeagueDefaultPresetPanel league={league} />}
        {loading && <Text role="status" c="dimmed">Загружаем этапы…</Text>}
        {error && <DiscoveryError retry={retry} partial={rows.length > 0} />}
        {!loading && !error && !rows.length && (
          <EmptyState title="Этапов пока нет" description="Соревнования лиги появятся здесь после публикации." />
        )}
        {rows.map((row, i) => <DiscoveryCard key={row.tournament.id} row={row} featured={i === 0} />)}
      </Stack>
    </div>
  )
}

function LeagueDefaultPresetPanel({ league }: { league: League }) {
  const queryClient = useQueryClient()
  const { data: presets = [] } = useFormatPresets()
  const NONE = '__none__'

  const mutation = useMutation({
    mutationFn: (presetId: string | null) =>
      updateLeague(league.id, { default_preset_id: presetId }),
    onSuccess: async () => {
      await Promise.all([
        invalidateTournamentLists(queryClient),
        queryClient.invalidateQueries({ queryKey: tournamentKeys.leagueSlug(league.slug) }),
        queryClient.invalidateQueries({ queryKey: tournamentKeys.leagueId(league.id) }),
      ])
    },
  })

  return (
    <Panel>
      <Stack gap="sm">
        <SectionTitle>Пресет по умолчанию</SectionTitle>
        <Text size="sm" c="dimmed">
          Подставляется при создании этапа этой лиги.
        </Text>
        <Select
          label="Формат"
          data={[
            { value: NONE, label: 'Не задан' },
            ...presets.map((p) => ({ value: p.id, label: p.name })),
          ]}
          value={league.default_preset_id ?? NONE}
          onChange={(v) => mutation.mutate(v && v !== NONE ? v : null)}
          searchable
          disabled={presets.length === 0}
          description={presets.length === 0 ? 'Сначала создайте пресет в штабе' : undefined}
        />
        {mutation.isError && (
          <Text size="sm" c="red">
            {(mutation.error as Error).message}
          </Text>
        )}
        {mutation.isSuccess && (
          <Text size="sm" c="dimmed">
            Сохранено
          </Text>
        )}
      </Stack>
    </Panel>
  )
}
