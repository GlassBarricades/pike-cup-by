import {Anchor, AppShell, Avatar, Box, Button, Group, Stack, Text, UnstyledButton,} from '@mantine/core'
import {Link, Outlet, useLocation, useNavigate} from 'react-router-dom'
import {useMutation, useQueryClient} from '@tanstack/react-query'
import {useAuth} from '../features/auth/AuthProvider'
import {canManageRoles, canManageTournament} from '../features/auth/permissions'
import {getFormat, legacyDrawMode, safeParseFormat} from '../features/tournament/formats'
import {slipPackIdForFormat} from '../features/tournament/slipPacks'
import {formatTournamentDate} from '../features/tournament/date'
import {deleteTournament, updateTournamentMeta} from '../features/tournament/api'
import {invalidateTournamentCard, invalidateTournamentLists, useSegments, useEntries, useMiniTours, useTourProtocol, useCatches} from '../features/tournament/hooks'
import {fishingScheduleReady} from '../features/tournament/scheduleEdit'
import {StatusBadge} from '../ui/StatusBadge'
import {StaffTournamentProvider, useStaffTournament,} from '../features/tournament/StaffTournamentContext'

export function StaffLayout() {
  return (
    <StaffTournamentProvider>
      <StaffChrome/>
    </StaffTournamentProvider>
  )
}

function StaffChrome() {
  const {user, profile, role} = useAuth()
  const {selected, setSelectedId} = useStaffTournament()
  const {pathname, search} = useLocation()
  const isOrg = canManageTournament(role)
  const showAdmin = canManageRoles(role)
  const title = isOrg ? 'Штаб' : 'Судейская'
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const params = new URLSearchParams(search)
  const isCreating = pathname === '/staff/tournament' && params.get('create') === '1'
  const inTournament = ['/staff/overview', '/staff/tournament', '/staff/entries', '/staff/draw', '/staff/catches'].includes(pathname)
  const currentTournament = isOrg && inTournament && !isCreating ? selected : null
  const tournamentFormat = currentTournament ? getFormat(currentTournament) : null
  const drawsEnabled = tournamentFormat != null && legacyDrawMode(tournamentFormat) !== 'none'
  const isDrawPrint = pathname === '/staff/tournament' && params.get('tab') === 'slips'
  const activeSection = pathname === '/staff/catches' ? 'results'
    : pathname === '/staff/draw' || isDrawPrint ? 'draw'
      : pathname === '/staff/entries' ? 'people' : 'prepare'

  const draft = currentTournament?.status === 'draft' ? currentTournament : null
  const segments = useSegments(currentTournament?.id)
  const minis = useMiniTours(currentTournament?.id)
  const entries = useEntries(currentTournament?.id)
  const protocol = useTourProtocol(currentTournament?.id)
  const catches = useCatches(currentTournament?.id)
  const hasFormat = currentTournament != null && safeParseFormat(currentTournament.format).success
  const scheduleReady = tournamentFormat != null && segments.isSuccess && minis.isSuccess &&
    fishingScheduleReady(segments.data, tournamentFormat) &&
    tournamentFormat.structure.tours.every((tour) =>
      Array.from({ length: tour.minis }, (_, index) => index + 1).every((number) =>
        minis.data.some((mini) => mini.tour_number === tour.number && mini.mini_number === number)))
  const hasEntries = entries.isSuccess && entries.data.some((entry) => entry.status === 'registered' || entry.status === 'confirmed')
  const hasResults = Boolean(protocol.data?.length || catches.data?.length)
  const failedPrep = [entries, segments, minis, catches, protocol].some((query) => query.isError)
  const missing = draft ? [
    ...(!draft.name.trim() || !draft.event_date || !draft.location.trim() ? ['Основное'] : []),
    ...(!hasFormat ? ['Формат'] : []),
    ...(segments.isSuccess && minis.isSuccess && !scheduleReady ? ['Расписание'] : []),
  ] : []
  const publish = useMutation({
    mutationFn: (id: string) => updateTournamentMeta(id, {status: 'published'}),
    onSuccess: async (_, id) => {
      await invalidateTournamentLists(queryClient)
      await invalidateTournamentCard(queryClient, id)
    },
  })
  const remove = useMutation({
    mutationFn: deleteTournament,
    onSuccess: async (_, id) => {
      setSelectedId(null)
      navigate('/staff', {replace: true})
      await invalidateTournamentLists(queryClient)
      queryClient.removeQueries({queryKey: ['tournament', id]})
    },
  })

  return (
    <AppShell
      header={{height: 52}}
      padding="md"
      styles={{
        main: {minHeight: '100dvh', background: 'var(--pc-bg)'},
        header: {
          background: 'var(--pc-bg)',
          borderBottom: '1px solid var(--pc-line)',
        },
      }}
    >
      <AppShell.Header>
        <Group h="100%" px={{base: "xs", sm: "md"}} justify="space-between" gap={4} wrap="nowrap">
          <Button component={Link} to="/" variant="default" size="sm" px="xs">
            Приложение
          </Button>
          <Group component="nav" aria-label="Разделы приложения" gap={4} wrap="nowrap">
            <Button component={Link} to="/staff" variant="light" color="signal" size="sm" px="xs" aria-current="true">
              {title}
            </Button>
            {showAdmin && (
              <Button component={Link} to="/admin" variant="default" size="sm" px="xs">
                Админка
              </Button>
            )}
            {user && (
              <Avatar
                component={Link}
                to="/profile"
                radius="xl"
                size="sm"
                color="signal"
                aria-label="Профиль"
              >
                {(profile?.full_name ?? user.email ?? '?').slice(0, 1).toUpperCase()}
              </Avatar>
            )}
          </Group>
        </Group>
      </AppShell.Header>

      <AppShell.Main>
        <Box maw={{base: '100%', sm: 720, xl: 1200}} mx="auto" w="100%">
          {currentTournament && (
            <Stack gap="sm" mb="md" className="pc-print-hide">
              <Anchor component={Link} to="/staff" size="sm" c="signal" w="fit-content">
                Все турниры
              </Anchor>
              <Group gap="xs" justify="space-between" align="flex-start" wrap="nowrap">
                <Group gap="xs" style={{minWidth: 0}}>
                  <Text fw={700} size="lg" style={{overflowWrap: 'anywhere'}}>{currentTournament.name}</Text>
                  <StatusBadge status={currentTournament.status}/>
                </Group>
                <UnstyledButton
                  disabled={remove.isPending}
                  style={{flexShrink: 0}}
                  onClick={() => {
                    if (window.confirm(`Удалить турнир «${currentTournament.name}» вместе с заявками, составами, уловами, расписанием, назначениями судей и регламентом?`)) {
                      remove.mutate(currentTournament.id)
                    }
                  }}
                >
                  <Text component="span" size="sm" c="#c70000" fw={700} td="underline">
                    {remove.isPending ? 'Удаление…' : 'Удалить турнир'}
                  </Text>
                </UnstyledButton>
              </Group>
              <Text size="sm" c="dimmed">
                {formatTournamentDate(currentTournament.event_date)} · {currentTournament.location}
              </Text>
              {(draft || currentTournament.status === 'live') && (
                <Group gap="xs">
                  {draft && (
                    <Button
                      color="signal"
                      loading={publish.isPending && publish.variables === draft.id}
                      disabled={!scheduleReady || missing.length > 0}
                      onClick={() => publish.mutate(draft.id)}
                    >
                      Опубликовать
                    </Button>
                  )}
                  {currentTournament.status === 'live' && (
                    <Button component={Link} to={`/staff/console?tournament=${currentTournament.id}`} variant="default">
                      Открыть судейский экран
                    </Button>
                  )}
                </Group>
              )}
              {draft && missing.length > 0 && (
                <Text size="sm" c="dimmed">Для публикации заполните: {missing.join(', ')}</Text>
              )}
              {draft && segments.isError && <Text size="sm" c="red">Не удалось загрузить расписание.</Text>}
              {publish.isError && publish.variables === currentTournament.id && (
                <Text size="sm" c="red">{publish.error.message}</Text>
              )}
              {remove.isError && remove.variables === currentTournament.id && (
                <Text size="sm" c="red">{remove.error.message}</Text>
              )}
              <Group component="nav" aria-label="Шаги турнира" gap={6}>
                {[
                  {key: 'prepare', label: 'Турнир и формат', to: '/staff/tournament?tab=card', available: true},
                  {key: 'people', label: 'Участники', to: '/staff/entries', available: hasFormat},
                  ...(drawsEnabled ? [{key: 'draw', label: 'Жеребьёвка', to: '/staff/draw', available: true}] : []),
                  {key: 'results', label: 'Ввод результатов', to: '/staff/catches', available: hasFormat && hasEntries},
                  {key: 'protocol', label: 'Протокол', to: `/tournament/${currentTournament.id}?tab=results&protocol=1`, available: hasResults},
                ].map(({key, label, to, available}) => {
                  const common = { size: 'sm' as const, mih: 44, styles: { label: { textTransform: 'none' as const, letterSpacing: 'normal' } },
                    color: key === activeSection ? 'signal' : 'gray',
                    variant: key === activeSection ? 'light' : 'subtle' }
                  return available ? (
                    <Button key={key} {...common} component={Link}
                      to={`${to}${to.includes('?') ? '&' : '?'}tournament=${currentTournament.id}`}
                      aria-current={key === activeSection ? 'page' : undefined}>{label}</Button>
                  ) : <Button key={key} {...common} disabled>{label}</Button>
                })}
              </Group>
              {failedPrep && <Text size="sm" c="red">Не удалось загрузить данные турнира.</Text>}
              {activeSection === 'draw' && tournamentFormat && slipPackIdForFormat(tournamentFormat) && (
                <Button component={Link} variant="default" size="sm" w="fit-content"
                  to={isDrawPrint
                    ? `/staff/draw?tournament=${currentTournament.id}`
                    : `/staff/tournament?tab=slips&tournament=${currentTournament.id}`}>
                  {isDrawPrint ? 'К жеребьёвке' : 'Печать жеребьёвки'}
                </Button>
              )}
            </Stack>
          )}
          <Outlet/>
        </Box>
      </AppShell.Main>
    </AppShell>
  )
}
