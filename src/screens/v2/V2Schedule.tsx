import { useEffect } from 'react'
import { Group, Stack, Text, Title } from '@mantine/core'
import { Link, useLocation } from 'react-router-dom'
import { getCurrentPhase, shiftTime } from '../../features/tournament/schedule'
import { useNow } from '../../features/tournament/useNow'
import { Timeline } from '../../ui'
import { RulesTab } from '../public/RulesTab'
import { useV2Tournament } from './context'
import { hasMap } from './standings'

const day = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'Europe/Minsk' })

export function V2Schedule() {
  const { tournament, segments } = useV2Tournament()
  const { hash } = useLocation()
  const now = useNow()
  const phase = getCurrentPhase(tournament, segments, now)
  const base = '/live/t/' + tournament.id
  const days = new Map<string, typeof segments>()
  for (const segment of [...segments].sort((a, b) => a.sort_order - b.sort_order)) {
    const date = day.format(shiftTime(segment.planned_starts_at, tournament.schedule_delay_minutes))
    const list = days.get(date) ?? []
    list.push(segment)
    days.set(date, list)
  }

  useEffect(() => {
    if (hash === '#schedule' || hash === '#rules') {
      document.getElementById(hash.slice(1))?.scrollIntoView()
    }
  }, [hash, tournament.id])

  return (
    <Stack gap="lg">
      <Group>
        <Link className="pc-results-action" to={base + '/teams'}>Участники и составы</Link>
        {hasMap(tournament) && <Link className="pc-results-action" to={base + '/map'}>Карта площадки</Link>}
        <Link className="pc-results-action" to="#rules">Регламент</Link>
      </Group>
      <section id="schedule">
        <Title order={2} size="h3">Расписание</Title>
        {!days.size ? <Text c="dimmed">Расписание ещё не опубликовано</Text> : (
          <Text c="dimmed" size="sm">
            Время по Минску.{tournament.schedule_paused_at && tournament.status !== 'finished' ? ' Турнир приостановлен.' : ''}
          </Text>
        )}
        {[...days].map(([date, list]) => (
          <div key={date}>
            {days.size > 1 && <Text fw={700} mt="md">{date}</Text>}
            <Timeline segments={list} activeKey={tournament.status !== 'finished' && phase.kind === 'active' ? phase.segment?.key : null} delayMinutes={tournament.schedule_delay_minutes} />
          </div>
        ))}
      </section>
      <section id="rules">
        <Title order={2} size="h3">Регламент</Title>
        <RulesTab tournament={tournament} />
      </section>
    </Stack>
  )
}
