import { Group, Stack, Text, Title } from '@mantine/core'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { getFormat, zoneLabel } from '../../features/tournament/formats'
import { formatPlace } from '../../features/tournament/scoring'
import { gramsLabel } from '../../features/tournament/spectator'
import { entryTeamName, isSoloEntry } from '../../features/tournament/types'
import { useV2Tournament } from './context'
import { WeighIns } from './V2Feed'
import { boards, detailLink, standings } from './standings'

export function V2Team() {
  const { entryId } = useParams()
  const [params] = useSearchParams()
  const data = useV2Tournament()
  const { tournament, entries, results } = data
  const format = getFormat(tournament)
  const entry = entries.find((item) => item.id === entryId)
  const scopes = boards(format, results).map(({ value }) => value)
  const memberId = params.get('member') ?? undefined
  const origin = params.get('from')
  const from = origin === 'matrix' || origin === 'about' || origin === 'feed' ? origin : undefined
  const scope = !memberId ? 'team' : params.get('junior') === '1' ? 'junior' : 'personal'
  const { rows, started, weighed } = standings(data, scope)
  const row = scopes.includes(scope)
    ? rows.find((item) => item.entryId === entryId && item.memberId === memberId)
    : null
  const base = '/live/t/' + tournament.id
  if (!entry || (memberId && !row)) {
    return (
      <Stack>
        <Text>Участник не найден в этом зачёте.</Text>
        <Link to={base + '/teams'}>Все участники</Link>
      </Stack>
    )
  }
  const solo = results.engine === 'individual' && isSoloEntry(entry)
  const members = (entry.roster ?? []).filter((m) => m.role === 'athlete')
  const title = row?.name ?? (solo ? members[0]?.full_name_snapshot : null) ?? entryTeamName(entry)
  const compare = new URLSearchParams({ scope, a: memberId ?? entry.id, ...(from ? { from } : {}) })
  const summedTour = scope === 'team' && results.engine === 'individual'
  const rounds = row?.tours.filter((round) => weighed.has(round.tour)) ?? []

  return (
    <Stack gap="md">
      <Stack gap="xs">
        <Title order={2} size="h3">{title}</Title>
        {scope === 'junior' && <Text size="sm">Юниорский зачёт</Text>}
        {memberId && !solo && <Link to={detailLink(tournament.id, entry.id, null, false, from)}>{entryTeamName(entry)}</Link>}
        {!memberId && members.length > 0 && (
          <Group gap="sm">
            {members.map((m) => {
              const juniorOnly = !scopes.includes('personal') && scopes.includes('junior') && m.is_junior
              return scopes.includes('personal') || juniorOnly ? (
                <Link key={m.id} to={detailLink(tournament.id, entry.id, m.id, juniorOnly, from)}>
                  {m.full_name_snapshot}
                </Link>
              ) : <Text key={m.id}>{m.full_name_snapshot}</Text>
            })}
          </Group>
        )}
      </Stack>
      {row && started && (
        <Stack gap="sm">
          <Group gap="md" className="pc-tabular">
            {row.place != null && <strong>Место: {formatPlace(row.place)} из {rows.length}</strong>}
            <strong>Вес: {gramsLabel(row.weight)}</strong>
            {row.sum != null && rounds.length > 1 && <Text>Сумма мест: {formatPlace(row.sum)}</Text>}
          </Group>
          {rounds.length > 0 && (
            <table className="pc-results-grid" aria-label="Результаты по турам">
              <thead>
                <tr>
                  <th scope="col" className="pc-result-name">Тур</th>
                  <th scope="col">{summedTour ? 'Сумма мест' : 'Место'}</th>
                  <th scope="col">Вес</th>
                </tr>
              </thead>
              <tbody>
                {rounds.map((round) => (
                  <tr key={round.tour}>
                    <th scope="row" className="pc-result-name">
                      {round.tour}{round.zone ? ' · ' + zoneLabel(format, round.zone) : ''}
                    </th>
                    <td>{formatPlace(round.place)}</td>
                    <td className="pc-result-num">{gramsLabel(round.weight)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {rows.length > 1 && scope !== 'junior' && (
            <Link to={base + '/compare?' + compare}>
              {memberId ? 'Сравнить с другим участником' : 'Сравнить с другой командой'}
            </Link>
          )}
        </Stack>
      )}
      <Title order={3} size="h4">Взвешивания</Title>
      <WeighIns key={memberId ?? entry.id} entryId={entry.id} memberId={memberId} />
    </Stack>
  )
}
