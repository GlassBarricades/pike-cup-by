import { useState } from 'react'
import { Button, Group, SegmentedControl, Stack, Text, TextInput } from '@mantine/core'
import { Link, useSearchParams } from 'react-router-dom'
import { getFormat, zoneCodes, zoneLabel } from '../../features/tournament/formats'
import { formatPlace } from '../../features/tournament/scoring'
import { gramsLabel } from '../../features/tournament/spectator'
import { useV2Tournament } from './context'
import { boards, detailLink, matchesName, standings } from './standings'

export function V2Table() {
  const data = useV2Tournament()
  const { tournament, results } = data
  const format = getFormat(tournament)
  const base = '/live/t/' + tournament.id
  const options = boards(format, results)
  const [params, setParams] = useSearchParams()
  const scope = options.find((s) => s.value === params.get('scope'))?.value ?? options[0]?.value
  const query = params.get('q') ?? ''
  const [filtersOpen, setFiltersOpen] = useState(false)
  const { rows, started, weighed, showPlaces } = standings(data, scope)
  const rounds = format.structure.tours.filter(({ number }) => weighed.has(number))
  const tour = rounds.find(({ number }) => String(number) === params.get('tour'))?.number
  const zoneOf = (row: typeof rows[number]) => tour
    ? row.tours.find((item) => item.tour === tour)?.zone
    : row.tours[0]?.zone
  const zones = zoneCodes(format).filter((code) => rows.some((row) => zoneOf(row) === code))
  const zone = zones.length > 1 ? zones.find((code) => code === params.get('zone')) : undefined
  const filterTours = rounds.length > 0 && format.structure.tours.length > 1
  const summedTour = tour && results.engine === 'individual' && scope === 'team'
  const showSum = !tour && showPlaces && (format.structure.tours.length > 1 || results.engine === 'individual')
  const visible = rows.filter((row) =>
    (!zone || zoneOf(row) === zone) && matchesName(query, row.name, row.team ?? '', ...row.members),
  ).map((row) => {
    const round = row.tours.find((item) => item.tour === tour)
    return {
      ...row,
      place: tour ? round?.place ?? null : row.place,
      weight: round?.weight ?? row.weight,
    }
  }).sort((a, b) => (a.place ?? Infinity) - (b.place ?? Infinity)
    || b.weight - a.weight || a.name.localeCompare(b.name, 'ru'))

  function change(key: string, value: string) {
    const next = new URLSearchParams(params)
    if (key === 'scope' || key === 'tour') next.delete('zone')
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  return (
    <Stack gap="sm">
      <Group gap="xs" justify="space-between">
        {options.length > 1 && (
          <SegmentedControl aria-label="Зачёт" data={options} value={scope} onChange={(v) => change('scope', v)} />
        )}
        <Link to={base + '/teams'}>Участники и составы</Link>
      </Group>
      <Group gap="xs" wrap="nowrap">
        <TextInput
          style={{ minWidth: 0, flex: 1 }}
          type="search"
          aria-label="Команда или фамилия"
          placeholder="Команда, фамилия"
          value={query}
          onChange={(event) => change('q', event.currentTarget.value)}
        />
        {(filterTours || zones.length > 1) && (
          <Button className="pc-filter-toggle" variant="default" px="sm" aria-expanded={filtersOpen}
            aria-controls="result-filters" onClick={() => setFiltersOpen(!filtersOpen)}>
            Фильтры
          </Button>
        )}
      </Group>
      {!filtersOpen && (tour || zone) && (
        <Text className="pc-filter-toggle" size="sm">
          {[tour && 'Тур ' + tour, zone && (tour ? '' : 'Старт: ') + zoneLabel(format, zone)].filter(Boolean).join(' · ')}
        </Text>
      )}
      {(filterTours || zones.length > 1) && (
        <div className="pc-filter-controls" id="result-filters" data-open={filtersOpen}>
          {filterTours && (
            <Group gap={6} role="group" aria-label="Тур">
              <Button size="sm" variant={!tour ? 'filled' : 'default'} aria-pressed={!tour} onClick={() => change('tour', '')}>
                Все туры
              </Button>
              {rounds.map(({ number }) => (
                <Button key={number} size="sm" variant={tour === number ? 'filled' : 'default'}
                  aria-pressed={tour === number} onClick={() => change('tour', String(number))}>
                  Тур {number}
                </Button>
              ))}
            </Group>
          )}
          {zones.length > 1 && (
            <Group gap={6} role="group" aria-label={tour ? 'Зона тура' : 'Стартовая зона'}>
              <Text size="sm">{tour ? 'Зона тура' : 'Стартовая зона'}</Text>
              <Button size="sm" variant={!zone ? 'filled' : 'default'} aria-pressed={!zone} onClick={() => change('zone', '')}>
                Все
              </Button>
              {zones.map((code) => (
                <Button key={code} size="sm" variant={code === zone ? 'filled' : 'default'}
                  aria-pressed={code === zone} onClick={() => change('zone', code)}>
                  {zoneLabel(format, code)}
                </Button>
              ))}
            </Group>
          )}
        </div>
      )}
      <Text size="sm" c="dimmed">
        {!started ? 'Зачётных взвешиваний ещё нет. Пока показываем состав участников.'
          : tour ? summedTour ? 'Сумма мест спортсменов команды в этом туре. Чем меньше, тем лучше.'
            : 'Места в выбранном туре по регламенту турнира.'
          : !showPlaces ? 'Пока сортируем по весу. Общие места появятся после взвешиваний во всех турах.'
          : showSum ? 'Чем меньше сумма мест, тем лучше.'
          : 'Нажмите на имя, чтобы увидеть детали.'}
      </Text>
      {visible.length === 0 ? (
        <Group>
          <Text role="status">{rows.length ? 'Никого не нашли' : 'Список участников пока пуст'}</Text>
          {(zone || query) && <Button variant="default" onClick={() => setParams({ scope }, { replace: true })}>Сбросить фильтры</Button>}
        </Group>
      ) : (
        <table className="pc-results-grid" aria-label="Таблица результатов">
          <thead>
            <tr>
              {started && <th scope="col">{summedTour ? 'Сумма мест' : 'Место'}</th>}
              <th scope="col" className="pc-result-name">{scope === 'team' ? 'Команда' : 'Участник'}</th>
              {showSum && <th scope="col">Сумма мест</th>}
              {started && <th scope="col">Вес</th>}
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr key={row.memberId ?? row.entryId}>
                {started && <td className="pc-result-num">{row.place == null ? '—' : formatPlace(row.place)}</td>}
                <th scope="row" className="pc-result-name">
                  <Link to={detailLink(tournament.id, row.entryId, row.memberId, scope === 'junior')}>
                    {row.name}
                    {row.team && <Text component="span" display="block" size="sm" c="dimmed">{row.team}</Text>}
                  </Link>
                </th>
                {showSum && <td className="pc-result-num">{row.sum == null ? '—' : formatPlace(row.sum)}</td>}
                {started && <td className="pc-result-num">{gramsLabel(row.weight)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Stack>
  )
}
