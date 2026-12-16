import { useState } from 'react'
import { Button, Group, SegmentedControl, Stack, Text, TextInput } from '@mantine/core'
import { Link } from 'react-router-dom'
import {
  getFormat,
  hasIndividualStandings,
  hasTeamStandings,
  zoneCodes,
  zoneLabel,
} from '../../features/tournament/formats'
import { formatPlace } from '../../features/tournament/scoring'
import { slotTitle } from '../../features/tournament/schedule'
import { gramsLabel, type MatrixCell } from '../../features/tournament/spectator'
import { useV2Tournament } from './context'
import { useV2Race } from './useV2Race'
import { detailLink, matchesName } from './standings'

export function V2Matrix() {
  const { tournament, results } = useV2Tournament()
  const race = useV2Race()
  const format = getFormat(tournament)
  const personal = results.engine === 'individual' && hasIndividualStandings(format)
  const teams = hasTeamStandings(format)
  const [mode, setMode] = useState('weight')
  const [selected, setSelected] = useState(teams ? 'team' : 'personal')
  const scope = !personal || (teams && selected === 'team') ? 'team' : 'personal'
  const source = scope === 'team' ? race.matrixTeams : race.matrix
  const hasJuniors = scope === 'personal' && source.some((row) => row.junior)
  const [juniors, setJuniors] = useState(false)
  const [query, setQuery] = useState('')
  const [selectedZone, setZone] = useState('')
  const zones = zoneCodes(format).filter((code) => source.some((row) => row.startZone === code))
  const zone = zones.length > 1 && zones.includes(selectedZone) ? selectedZone : ''
  const rows = source.filter((row) =>
    (!zone || row.startZone === zone) && (!hasJuniors || !juniors || row.junior)
    && matchesName(query, row.teamName, ...row.rosterNames),
  )
  const maxWeight = Math.max(1, ...source.flatMap((row) => row.cells.map((cell) => cell.grams ?? 0)))
  const worstPlace = Math.max(1, ...source.flatMap((row) => row.cells.map((cell) => cell.place ?? 0)))

  return (
    <Stack gap="sm">
      <Group gap="xs" justify="space-between">
        {personal && teams && (
          <SegmentedControl
            aria-label="Зачёт"
            value={scope}
            onChange={(v) => { setSelected(v); setZone('') }}
            data={[
              { value: 'team', label: 'Команды' },
              { value: 'personal', label: 'Личный' },
            ]}
          />
        )}
        {source.length > 1 && (
          <Link className="pc-results-action" to={'/live/t/' + tournament.id + '/compare?from=matrix&scope=' + scope}>Сравнить</Link>
        )}
      </Group>
      <TextInput type="search" aria-label="Поиск в матрице" placeholder="Команда или фамилия"
        value={query} onChange={(event) => setQuery(event.currentTarget.value)} />
      {(zones.length > 1 || hasJuniors) && (
        <Group gap={6}>
          {zones.length > 1 && (
            <>
              <Text size="sm">Стартовая зона</Text>
              {['', ...zones].map((code) => (
                <Button key={code} size="sm" variant={zone === code ? 'filled' : 'default'}
                  aria-pressed={zone === code} onClick={() => setZone(code)}>
                  {code ? zoneLabel(format, code) : 'Все'}
                </Button>
              ))}
            </>
          )}
          {hasJuniors && (
            <Button size="sm" variant={juniors ? 'filled' : 'default'} aria-pressed={juniors} onClick={() => setJuniors(!juniors)}>
              Только юниоры
            </Button>
          )}
        </Group>
      )}
      <SegmentedControl
        aria-label="Цвет ячеек"
        value={mode}
        onChange={setMode}
        data={[
          { value: 'weight', label: 'Цвет по весу' },
          { value: 'place', label: 'Цвет по месту' },
        ]}
      />
      <Text size="sm" c="dimmed">
        В ячейке вес за мини-тур и место после него. Прочерк означает, что взвешивания нет.
      </Text>
      {!race.slots.length ? <Text>Мини-туры ещё не опубликованы.</Text> :
        !rows.length ? <Text role="status">{source.length ? 'Никого не нашли' : 'Список пока пуст'}</Text> : (
          <div className="pc-matrix" tabIndex={0} role="region" aria-label="Матрица результатов, прокрутка по горизонтали">
            <table aria-label="Результаты по мини-турам">
              <thead>
                <tr>
                  <th scope="col">{scope === 'team' ? 'Команда' : 'Спортсмен'}</th>
                  {race.slots.map((slot) => (
                    <th scope="col" key={slot.tour + '-' + slot.mini}>
                      {slotTitle(slot).replace(' тур · ', ' · ')}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.rosterMemberId ?? row.entryId}>
                    <th scope="row">
                      <Link to={detailLink(tournament.id, row.entryId, row.rosterMemberId, false, 'matrix')}>
                        {row.athleteName ?? row.teamName}
                      </Link>
                      {row.athleteName && <Text size="xs" c="dimmed">{row.teamName}{row.junior ? ' · юниор' : ''}</Text>}
                    </th>
                    {row.cells.map((cell, index) => (
                      <td key={index} style={{ background: cellColor(cell, mode, maxWeight, worstPlace) }}>
                        {cell.grams == null ? '—' : gramsLabel(cell.grams)}
                        {cell.place != null && <Text size="xs">Место {formatPlace(cell.place)}</Text>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </Stack>
  )
}

function cellColor(cell: MatrixCell, mode: string, maxWeight: number, worstPlace: number): string {
  if (cell.grams == null) return 'transparent'
  if (mode === 'weight') {
    const mix = Math.round(6 + (cell.grams / maxWeight) * 44)
    return 'color-mix(in srgb, var(--pc-signal) ' + mix + '%, var(--pc-panel))'
  }
  if (cell.place == null) return 'transparent'
  const mix = Math.round(6 + (1 - (cell.place - 1) / Math.max(1, worstPlace - 1)) * 44)
  return 'color-mix(in srgb, var(--pc-zone-a) ' + mix + '%, var(--pc-panel))'
}
