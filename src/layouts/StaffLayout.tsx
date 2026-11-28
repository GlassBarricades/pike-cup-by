import {Anchor, AppShell, Avatar, Box, Button, Group, Stack, Text, UnstyledButton,} from '@mantine/core'
import {Link, Outlet, useLocation, useNavigate} from 'react-router-dom'
import {useMutation, useQueryClient} from '@tanstack/react-query'
import {useAuth} from '../features/auth/AuthProvider'
import {canManageRoles, canManageTournament} from '../features/auth/permissions'
import {getFormat, legacyDrawMode} from '../features/tournament/formats'
import {slipPackIdForFormat} from '../features/tournament/slipPacks'
import {formatTournamentDate} from '../features/tournament/date'
import {deleteTournament, updateTournamentMeta} from '../features/tournament/api'
import {invalidateTournamentCard, invalidateTournamentLists, useSegments} from '../features/tournament/hooks'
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
  const activeSection = pathname === '/staff/catches' ? 'results'
    : pathname === '/staff/entries' || pathname === '/staff/draw' || params.get('tab') === 'slips' ? 'people'
      : 'prepare'

  const draft = currentTournament?.status === 'draft' ? currentTournament : null
  const segments = useSegments(draft?.id)
  const missing = draft ? [
    ...(!draft.name.trim() || !draft.event_date || !draft.location.trim() ? ['Основное'] : []),
    ...(!draft.format ? ['Формат'] : []),
    ...(segments.isSuccess && !fishingScheduleReady(segments.data, getFormat(draft)) ? ['Расписание'] : []),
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
                      disabled={!segments.isSuccess || missing.length > 0}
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
              <Group component="nav" aria-label="Разделы турнира" gap={6} grow>
                {[
                  {key: 'prepare', label: 'Настройки', to: '/staff/overview'},
                  {key: 'people', label: 'Участники', to: '/staff/entries'},
                  {key: 'results', label: 'Результаты', to: '/staff/catches'},
                ].map(({key, label, to}) => (
                  <Button
                    key={key}
                    component={Link}
                    to={`${to}${to.includes('?') ? '&' : '?'}tournament=${currentTournament.id}`}
                    aria-current={key === activeSection ? 'page' : undefined}
                    color={key === activeSection ? 'signal' : 'gray'}
                    variant={key === activeSection ? 'light' : 'subtle'}
                    size="compact-sm"
                    mih={44}
                  >
                    {label}
                  </Button>
                ))}
              </Group>
              {activeSection === 'people' && tournamentFormat && legacyDrawMode(tournamentFormat) !== 'none' && (
                <Group gap="sm">
                  <Anchor component={Link} to={`/staff/entries?tournament=${currentTournament.id}`}
                          size="sm">Заявки</Anchor>
                  <Anchor component={Link} to={`/staff/draw?tournament=${currentTournament.id}`}
                          size="sm">Жеребьёвка</Anchor>
                  {slipPackIdForFormat(tournamentFormat) && (
                    <Anchor component={Link} to={`/staff/tournament?tab=slips&tournament=${currentTournament.id}`}
                            size="sm">Печать жеребьёвки</Anchor>
                  )}
                </Group>
              )}
              {activeSection === 'results' && (
                <Anchor component={Link} to={`/tournament/${currentTournament.id}?tab=results`} size="sm">
                  Итоговая таблица и протокол
                </Anchor>
              )}
            </Stack>
          )}
          <Outlet/>
        </Box>
      </AppShell.Main>
    </AppShell>
  )
}
