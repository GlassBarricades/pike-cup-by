import { useState } from 'react'
import { Button, NumberInput, Select, Stack, Table, Text } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { saveTourProtocol } from '../../features/tournament/api'
import { getFormat, usesZones, zoneFor } from '../../features/tournament/formats'
import { tourProtocolKey, useAthleteDraws, useCatches, useEntries, useMiniTours, useTourProtocol } from '../../features/tournament/hooks'
import { entryListTitle, type Tournament, type TourProtocolResult, type ZoneCode } from '../../features/tournament/types'
import { Panel, SectionTitle } from '../../ui'

export function TourProtocolEditor({ tournament, judgeZone }: { tournament: Tournament; judgeZone?: ZoneCode | null }) {
  const format = getFormat(tournament)
  const personal = format.participants.catchUnit === 'athlete'
  const zoned = usesZones(format)
  const entries = useEntries(tournament.id)
  const catches = useCatches(tournament.id)
  const miniTours = useMiniTours(tournament.id)
  const draws = useAthleteDraws(personal && zoned ? tournament.id : undefined)
  const protocol = useTourProtocol(tournament.id)
  const [selectedTour, setSelectedTour] = useState<string | null>(null)
  const tour = format.structure.tours.find((row) => String(row.number) === selectedTour)?.number
    ?? format.structure.tours[0].number

  if (format.catch.measure !== 'weight' || format.catch.species.enabled ||
      format.catch.minFishWeightG != null || format.catch.bagLimit != null) {
    return <Text size="sm" c="dimmed">Для этого формата нужна запись каждой рыбы.</Text>
  }

  const queries = [entries, catches, miniTours, protocol, ...(personal && zoned ? [draws] : [])]
  if (queries.some((query) => query.isError)) return <Text c="red">Не удалось загрузить данные протокола.</Text>
  if (queries.some((query) => query.isPending)) return <Text size="sm">Загрузка итогов…</Text>

  const miniIds = new Set(miniTours.data?.filter((mini) => mini.tour_number === tour).map((mini) => mini.id))
  const rows = entries.data?.filter((entry) => entry.status === 'registered' || entry.status === 'confirmed').flatMap((entry) => {
    if (!personal) return [{ entryId: entry.id, memberId: null as string | null, name: entryListTitle(entry), zone: zoneFor(format, entry.start_zone, tour) }]
    return (entry.roster ?? []).filter((member) => member.role === 'athlete').map((member) => ({
      entryId: entry.id, memberId: member.id, name: member.full_name_snapshot,
      zone: draws.data?.filter((draw) => draw.roster_member_id === member.id && draw.tour_number === tour)
        .sort((a, b) => a.mini_number - b.mini_number)[0]?.zone ?? null,
    }))
  }).filter((row) => judgeZone === undefined || !zoned || row.zone === judgeZone) ?? []
  return (
    <Panel>
      <Stack gap="sm">
        <SectionTitle>Итоги тура</SectionTitle>
        <Select label="Тур" allowDeselect={false} value={String(tour)} onChange={setSelectedTour}
          data={format.structure.tours.map(({ number }) => ({ value: String(number), label: `Тур №${number}` }))} />
        {rows.length === 0 ? <Text size="sm" c="dimmed">Нет участников для ввода.</Text> : (
          <Table.ScrollContainer minWidth={500}>
            <Table verticalSpacing="xs">
              <Table.Thead><Table.Tr><Table.Th>Участник</Table.Th><Table.Th>Вес, г</Table.Th><Table.Th>Рыб</Table.Th><Table.Th>Состояние</Table.Th></Table.Tr></Table.Thead>
              <Table.Tbody>
                {rows.map((row) => {
                  const existing = protocol.data?.find((result) => result.entry_id === row.entryId &&
                    result.roster_member_id === row.memberId && result.tour_number === tour)
                  const detailed = catches.data?.filter((caught) => caught.entry_id === row.entryId &&
                    (caught.roster_member_id ?? null) === row.memberId && miniIds.has(caught.mini_tour_id)) ?? []
                  return <ProtocolRow key={JSON.stringify([tournament.id, tour, row.entryId, row.memberId, existing?.weight_grams, existing?.fish_count])}
                    name={row.name} existing={existing} detailedWeights={detailed.map((caught) => caught.weight_grams)}
                    missingZone={zoned && !row.zone && (format.scoring.group === 'zone_tour' || judgeZone !== undefined)}
                    identity={{ tournament_id: tournament.id, tour_number: tour, entry_id: row.entryId, roster_member_id: row.memberId }} />
                })}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
      </Stack>
    </Panel>
  )
}

function ProtocolRow({ name, existing, detailedWeights, missingZone, identity }: {
  name: string
  existing: TourProtocolResult | undefined
  detailedWeights: number[]
  missingZone: boolean
  identity: Pick<TourProtocolResult, 'tournament_id' | 'tour_number' | 'entry_id' | 'roster_member_id'>
}) {
  const [weight, setWeight] = useState<number | string>(existing?.weight_grams ?? '')
  const [fish, setFish] = useState<number | string>(existing?.fish_count ?? '')
  const client = useQueryClient()
  const save = useMutation({
    mutationFn: ({ grams, count }: { grams: number; count: number }) =>
      saveTourProtocol({ ...identity, weight_grams: grams, fish_count: count }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: tourProtocolKey(identity.tournament_id) })
      await client.invalidateQueries({ queryKey: ['team'] })
      await client.invalidateQueries({ queryKey: ['v2', 'season-digest'] })
    },
  })
  const locked = missingZone || detailedWeights.length > 0
  return (
    <Table.Tr>
      <Table.Td>{name}</Table.Td>
      <Table.Td><NumberInput aria-label={`Вес, ${name}`} min={0} max={2147483647} allowDecimal={false} value={weight} onChange={setWeight} disabled={locked || save.isPending} /></Table.Td>
      <Table.Td><NumberInput aria-label={`Рыб, ${name}`} min={0} max={2147483647} allowDecimal={false} value={fish} onChange={setFish} disabled={locked || save.isPending} /></Table.Td>
      <Table.Td>
        {locked ? <Text size="xs">{detailedWeights.length > 0 ? `Подробные записи: ${detailedWeights.join(', ')} г` : 'Назначьте зону'}</Text> : (
          <Stack gap={4} align="start">
            <Text size="xs" c="dimmed">{existing ? `Сохранено: ${existing.weight_grams} г / ${existing.fish_count} рыб` : 'Не внесено'}</Text>
            <Button size="compact-sm" variant="default" loading={save.isPending}
              disabled={typeof weight !== 'number' || typeof fish !== 'number' || (weight === 0) !== (fish === 0)}
              onClick={() => { if (typeof weight === 'number' && typeof fish === 'number') save.mutate({ grams: weight, count: fish }) }}>Сохранить</Button>
          </Stack>
        )}
        {save.isError && <Text size="xs" c="red">{save.error.message}</Text>}
      </Table.Td>
    </Table.Tr>
  )
}
