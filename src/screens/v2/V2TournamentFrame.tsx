import { useEffect } from 'react'
import { Button, Group, Stack, Text, Title } from '@mantine/core'
import { Link, NavLink, Outlet, useLocation, useNavigationType } from 'react-router-dom'
import { formatTournamentDate } from '../../features/tournament/date'
import { useNow } from '../../features/tournament/useNow'
import { getDiscoveryStage } from '../public/discovery'
import { useV2Tournament } from './context'
import './spectator.css'

const sections = [
  ['table', 'Таблица'],
  ['matrix', 'Матрица'],
  ['feed', 'Взвешивания'],
  ['about', 'О турнире'],
] as const

export function V2SectionNav() {
  const { tournament } = useV2Tournament()
  const { pathname, search } = useLocation()
  const base = '/live/t/' + tournament.id
  const section = pathname.slice(base.length + 1).split('/')[0]
  const origin = new URLSearchParams(search).get('from')
  const activeSection = section === 'teams' ? 'about'
    : section === 'team' || section === 'compare'
      ? (origin === 'matrix' || origin === 'about' || origin === 'feed' ? origin : 'table')
      : section
  return (
    <nav className="pc-results-nav" aria-label="Разделы турнира">
      {sections.map(([key, label]) => {
        return (
          <NavLink
            key={key}
            to={base + '/' + key}
            className={() => key === activeSection || (key === 'about' && section === 'map') ? 'is-selected' : undefined}
          >
            {label}
          </NavLink>
        )
      })}
    </nav>
  )
}

export function V2TournamentFrame() {
  const { tournament, segments, refresh, refreshing, refreshFailed, catchesUpdatedAt } = useV2Tournament()
  const { pathname, search, hash } = useLocation()
  const navigation = useNavigationType()
  const member = new URLSearchParams(search).get('member')
  useEffect(() => {
    if (!hash && navigation === 'PUSH') window.scrollTo({ top: 0 })
  }, [pathname, member, hash, navigation])
  const now = useNow()
  const stage = getDiscoveryStage(tournament, segments, now)
  const status = { registration: 'До старта', live: 'Идёт турнир', completed: 'Завершён' }[stage]
  const time = new Date(catchesUpdatedAt).toLocaleTimeString('ru-RU', {
    hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Europe/Minsk',
  })
  return (
    <Stack gap="md" className="pc-results">
      <Stack gap={4}>
        <Group justify="space-between">
          <Link to="/tournament">Все турниры</Link>
          <Text size="sm" fw={600}>{status}</Text>
        </Group>
        <Title order={1} className="pc-display" size="h2">{tournament.name}</Title>
        <Text size="sm" c="dimmed">
          {[formatTournamentDate(tournament.event_date), tournament.location].filter(Boolean).join(' · ')}
        </Text>
      </Stack>
      <V2SectionNav />
      {((stage === 'live' && catchesUpdatedAt > 0) || refreshFailed) && (
        <Group gap="xs" justify="space-between" wrap="nowrap">
          <Text size="sm" role={refreshFailed ? 'alert' : 'status'}>
            {refreshFailed
              ? 'Не удалось обновить данные. Показаны сохранённые результаты.'
              : refreshing ? 'Обновляем…' : 'Взвешивания на ' + time + ' (Минск)'}
          </Text>
          <Button size="sm" variant="default" loading={refreshing} onClick={refresh}>
            {refreshFailed ? 'Повторить' : 'Обновить'}
          </Button>
        </Group>
      )}
      <Outlet />
    </Stack>
  )
}
