import { Group, SegmentedControl, Select, Stack, Text, Title } from '@mantine/core'
import { Link, useSearchParams } from 'react-router-dom'
import { getFormat, hasIndividualStandings, hasTeamStandings } from '../../features/tournament/formats'
import { slotTitle } from '../../features/tournament/schedule'
import { gramsLabel } from '../../features/tournament/spectator'
import { useV2Tournament } from './context'
import { useV2Race } from './useV2Race'

export function V2Compare() {
  const { tournament, results } = useV2Tournament()
  const race = useV2Race()
  const format = getFormat(tournament)
  const personal = results.engine === 'individual' && hasIndividualStandings(format)
  const teams = hasTeamStandings(format)
  const [params, setParams] = useSearchParams()
  const from = params.get('from')
  const origin: Record<string, string> = from === 'matrix' || from === 'about' || from === 'feed' ? { from } : {}
  const requested = params.get('scope')
  const scope = teams && (!personal || requested === 'team' ||
    (!requested && race.matrixTeams.some((row) => row.entryId === params.get('a')))) ? 'team' : 'personal'
  const matrix = scope === 'team' ? race.matrixTeams : race.matrix
  const options = matrix.map((row) => ({
    value: row.rosterMemberId ?? row.entryId,
    label: row.athleteName ? row.athleteName + ' · ' + row.teamName : row.teamName,
  }))
  const left = options.find((opt) => opt.value === params.get('a')) ?? options[0]
  const others = options.filter((opt) => opt.value !== left?.value)
  const right = others.find((opt) => opt.value === params.get('b')) ?? others[0]
  const a = matrix.find((row) => (row.rosterMemberId ?? row.entryId) === left?.value)
  const b = matrix.find((row) => (row.rosterMemberId ?? row.entryId) === right?.value)
  return (
    <Stack gap="sm">
      <Group justify="space-between" align="center" gap="xs">
        <Title order={2} size="h3">Сравнение</Title>
        <Link className="pc-results-action" to={'/live/t/' + tournament.id + '/matrix'}>К матрице</Link>
      </Group>
      {personal && teams && (
        <SegmentedControl
          aria-label="Зачёт"
          value={scope}
          onChange={(v) => setParams({ ...origin, scope: v }, { replace: true })}
          data={[
            { value: 'team', label: 'Команды' },
            { value: 'personal', label: 'Личный' },
          ]}
        />
      )}
      {!a || !b ? (
        <Text>Для сравнения нужно хотя бы два участника этого зачёта.</Text>
      ) : (
        <>
          <Select
            label={scope === 'personal' ? 'Первый спортсмен' : 'Первая команда'}
            data={options.filter((opt) => opt.value !== right.value)}
            value={left.value}
            onChange={(value) => value && setParams({ ...origin, scope, a: value, b: right.value }, { replace: true })}
            searchable
            allowDeselect={false}
          />
          <Select
            label={scope === 'personal' ? 'Второй спортсмен' : 'Вторая команда'}
            data={others}
            value={right.value}
            onChange={(value) => value && setParams({ ...origin, scope, a: left.value, b: value }, { replace: true })}
            searchable
            allowDeselect={false}
          />
          {!race.slots.length ? <Text>Мини-туры ещё не опубликованы.</Text> : (
            <table className="pc-results-grid pc-comparison" style={{ tableLayout: 'fixed' }} aria-label="Вес в мини-турах">
              <thead>
                <tr>
                  <th scope="col">Мини-тур</th>
                  <th scope="col">{a.athleteName ?? a.teamName}</th>
                  <th scope="col">{b.athleteName ?? b.teamName}</th>
                </tr>
              </thead>
              <tbody>
                {race.slots.map((slot, index) => (
                  <tr key={slot.tour + '-' + slot.mini}>
                    <th scope="row">{slotTitle(slot)}</th>
                    {[a, b].map((row) => {
                      const grams = row.cells[index]?.grams
                      return <td key={row.rosterMemberId ?? row.entryId}>{grams == null ? '—' : gramsLabel(grams)}</td>
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </Stack>
  )
}
