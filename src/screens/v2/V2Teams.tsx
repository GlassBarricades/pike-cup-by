import { Stack, Text, TextInput, Title } from '@mantine/core'
import { Link, useSearchParams } from 'react-router-dom'
import { getFormat, hasIndividualStandings, isAthleteCatch } from '../../features/tournament/formats'
import { entryTeamName, isSoloEntry } from '../../features/tournament/types'
import { useV2Tournament } from './context'
import { detailLink, matchesName } from './standings'

export function V2Teams() {
  const { tournament, entries } = useV2Tournament()
  const format = getFormat(tournament)
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const rows = entries
    .filter((entry) => entry.status === 'registered' || entry.status === 'confirmed')
    .map((entry) => {
      const members = (entry.roster ?? []).filter((m) => m.role === 'athlete')
      const solo = isAthleteCatch(format) && isSoloEntry(entry)
      const name = solo ? members[0]?.full_name_snapshot ?? entryTeamName(entry) : entryTeamName(entry)
      const names = members.map((m) => m.full_name_snapshot)
      const to = detailLink(tournament.id, entry.id, solo && hasIndividualStandings(format) ? members[0]?.id : null, false, 'about')
      return { id: entry.id, name, names, solo, to }
    })
    .filter((entry) => matchesName(query, entry.name, ...entry.names))
    .sort((a, b) => a.name.localeCompare(b.name, 'ru', { numeric: true }))

  return (
    <Stack gap="sm">
      <Title order={2} size="h3">Участники и составы</Title>
      <TextInput type="search" placeholder="Команда или фамилия" aria-label="Команда или фамилия"
        value={query} onChange={(e) => setParams({ q: e.currentTarget.value }, { replace: true })} />
      <div>
        {!rows.length && <Text c="dimmed" role="status">{query.trim() ? 'Никого не нашли' : 'Список пока пуст'}</Text>}
        {rows.map(({ id, name, names, to, solo }) => (
          <div className="pc-result-line" key={id}>
            <div>
              <Link to={to}>{name}</Link>
              <Text size="sm" c="dimmed">{solo ? 'Личный зачёт' : names.join(', ')}</Text>
            </div>
          </div>
        ))}
      </div>
    </Stack>
  )
}
