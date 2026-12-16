import { useMemo, useState } from 'react'
import { Button, Stack, Text, TextInput } from '@mantine/core'
import { Link } from 'react-router-dom'
import { formatCatchClock } from '../../features/tournament/catchLog'
import { getFormat, hasIndividualStandings, scoringCatches } from '../../features/tournament/formats'
import { slotTitle } from '../../features/tournament/schedule'
import { entryTeamName } from '../../features/tournament/types'
import { gramsLabel } from '../../features/tournament/spectator'
import { useV2Tournament } from './context'
import { detailLink, matchesName } from './standings'

const day = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'Europe/Minsk' })

export function WeighIns({ entryId, memberId }: { entryId?: string; memberId?: string }) {
  const { tournament, entries, catches, miniTours } = useV2Tournament()
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(40)
  const rows = useMemo(() => {
    const format = getFormat(tournament)
    const counted = new Set(scoringCatches(format, catches))
    const entryById = new Map(entries.map((entry) => [entry.id, entry]))
    const miniById = new Map(miniTours.map((mini) => [mini.id, mini]))
    return catches
      .filter((row) => (!entryId || row.entry_id === entryId) && (!memberId || row.roster_member_id === memberId))
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      .map((row) => {
        const entry = entryById.get(row.entry_id)
        const member = entry?.roster?.find((m) => m.id === row.roster_member_id)
        const mini = miniById.get(row.mini_tour_id)
        const team = entry ? entryTeamName(entry) : 'Участник не указан'
        const name = member ? [member.full_name_snapshot, entry?.team_id && !entryId ? team : ''].filter(Boolean).join(' · ') : team
        const title = mini ? slotTitle({ tour: mini.tour_number, mini: mini.mini_number }) : ''
        const personal = hasIndividualStandings(format) && member
        const to = entry && (!entryId || (personal && !memberId))
          ? detailLink(tournament.id, entry.id, personal ? member.id : null, false, entryId ? undefined : 'feed')
          : null
        return { row, name, title, to, counted: counted.has(row) }
      })
  }, [catches, entries, tournament, miniTours, entryId, memberId])
  const visible = rows.filter(({ name }) => matchesName(query, name))
  return (
    <Stack gap="xs">
      {!entryId && rows.length > 0 && (
        <TextInput
          type="search" aria-label="Поиск по взвешиваниям" placeholder="Команда или фамилия"
          value={query} onChange={(event) => {
            setQuery(event.currentTarget.value)
            setLimit(40)
          }}
        />
      )}
      <div>
        {visible.length === 0 && <Text c="dimmed" role="status">{rows.length ? 'Никого не нашли' : 'Взвешиваний ещё нет'}</Text>}
        {visible.slice(0, limit).map(({ row, name, title, to, counted }) => (
          <div className="pc-result-line" key={row.id}>
            <div>
              {to ? <Link to={to}>{name}</Link> : !entryId || (row.roster_member_id && !memberId) ? name : null}
              <Text size="sm" c="dimmed">
                <time dateTime={row.created_at}>{day.format(new Date(row.created_at))}, {formatCatchClock(row.created_at)}</time>
                {title && ' · ' + title}{row.species && ' · ' + row.species}
              </Text>
              {!counted && <Text size="sm">Вне зачёта</Text>}
            </div>
            <strong className="pc-tabular" style={{ whiteSpace: 'nowrap' }}>{gramsLabel(row.weight_grams)}</strong>
          </div>
        ))}
      </div>
      {visible.length > limit && (
        <Button variant="default" onClick={() => setLimit((n) => n + 40)}>Показать ещё</Button>
      )}
    </Stack>
  )
}

export function V2Feed() {
  return (
    <Stack gap="xs">
      <Text size="sm" c="dimmed">Сначала последние взвешивания. Время указано по Минску.</Text>
      <WeighIns />
    </Stack>
  )
}
