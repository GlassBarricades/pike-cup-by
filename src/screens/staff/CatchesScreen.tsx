import { TourProtocolEditor } from './TourProtocolEditor'
import { useTourProtocol } from '../../features/tournament/hooks'
import { Fragment, useMemo, useState } from 'react'
import {
  Badge,
  Button,
  Group,
  NumberInput,
  Select,
  Stack,
  Table,
  Text,
  TextInput,
} from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { IconFileSpreadsheet, IconFileTypePdf, IconSearch } from '@tabler/icons-react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { addCatch, deleteCatch, updateCatchWeight } from '../../features/tournament/api'
import { useAuth } from '../../features/auth/AuthProvider'
import {
  buildAthleteExportTable,
  buildExportMeta,
  buildTeamExportTable,
  downloadPdf,
  downloadXlsx,
  type ExportStandingKind,
} from '../../features/tournament/exportStandings'
import { getFormat, isIndividual, usesUniversalScoring, usesZones } from '../../features/tournament/formats'
import { computeResults } from '../../features/tournament/formats/results'
import {
  tournamentKeys,
  useAthleteDraws,
  useCatchAuthors,
  useCatches,
  useCatchRevisions,
  useEntries,
  useMiniTours,
} from '../../features/tournament/hooks'
import { useStaffTournament } from '../../features/tournament/StaffTournamentContext'
import { useTournamentDayClosed } from '../../features/tournament/useTournamentDayClosed'
import { oppositeZone } from '../../features/tournament/schedule'
import {
  entryTeamColumn,
  entryTeamName,
  type AthleteDraw,
  type CatchRow,
  type CatchRevision,
  type MiniTour,
  type TournamentEntry,
  type TournamentRosterMember,
} from '../../features/tournament/types'
import { EmptyState, PageHero, Panel, SectionTitle } from '../../ui'

function miniTourLabel(entry: TournamentEntry | undefined, mini: MiniTour): string {
  const tourLabel = mini.tour_number === 1 ? 'I' : mini.tour_number === 2 ? 'II' : String(mini.tour_number)
  const zone =
    mini.tour_number === 1 ? (entry?.start_zone ?? null) : oppositeZone(entry?.start_zone)
  const zonePart = zone ? ` · зона ${zone}` : ''
  return `${tourLabel} тур · МТ ${mini.mini_number}${zonePart}`
}

function formatLogTime(iso: string): string {
  return new Date(iso).toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function authorName(
  authors: Map<string, { full_name: string | null }> | undefined,
  userId: string | null | undefined,
): string {
  if (!userId) return '—'
  return authors?.get(userId)?.full_name?.trim() || 'Судья'
}

function findMember(
  entry: TournamentEntry | undefined,
  rosterMemberId: string | null,
): TournamentRosterMember | undefined {
  if (!entry || !rosterMemberId) return undefined
  return (entry.roster ?? []).find((m) => m.id === rosterMemberId)
}

function findDraw(
  draws: AthleteDraw[],
  rosterMemberId: string | null,
  mini: MiniTour | undefined,
): AthleteDraw | undefined {
  if (!rosterMemberId || !mini) return undefined
  return draws.find(
    (d) =>
      d.roster_member_id === rosterMemberId &&
      d.tour_number === mini.tour_number &&
      d.mini_number === mini.mini_number,
  )
}

function slotLabel(
  entry: TournamentEntry | undefined,
  mini: MiniTour | undefined,
  draw: AthleteDraw | undefined,
  zonesOnly: boolean,
  individual: boolean,
  zoned: boolean,
): string {
  if (!mini) return '—'
  const tourLabel = mini.tour_number === 1 ? 'I' : mini.tour_number === 2 ? 'II' : String(mini.tour_number)
  const parts = [`${tourLabel} тур`, `МТ ${mini.mini_number}`]
  if (!zoned) return parts.join(' · ')
  if (individual && draw) {
    parts.push(`зона ${draw.zone}`)
    if (!zonesOnly) parts.push(`сектор ${draw.sector}`)
  } else if (!individual) {
    const zone =
      mini.tour_number === 1 ? (entry?.start_zone ?? null) : oppositeZone(entry?.start_zone)
    if (zone) parts.push(`зона ${zone}`)
  }
  return parts.join(' · ')
}

function revisionActionLabel(action: CatchRevision['action']): string {
  if (action === 'insert') return 'Создано'
  if (action === 'delete') return 'Удалено'
  return 'Было'
}

export function CatchesScreen() {
  const { user } = useAuth()
  const { selected: tournament } = useStaffTournament()
  const { data: protocol } = useTourProtocol(tournament?.id)
  const closed = useTournamentDayClosed()
  const { data: entries = [] } = useEntries(tournament?.id)
  const { data: miniTours = [] } = useMiniTours(tournament?.id)
  const { data: catches = [] } = useCatches(tournament?.id)
  const { data: draws = [] } = useAthleteDraws(tournament?.id)
  const entryIds = useMemo(() => entries.map((entry) => entry.id), [entries])
  const { data: revisions = [] } = useCatchRevisions(tournament?.id, entryIds)
  const { data: authors } = useCatchAuthors([
    ...catches.map((c) => ({ created_by: c.created_by })),
    ...revisions.map((revision) => ({ created_by: revision.actor_id })),
  ])
  const queryClient = useQueryClient()

  const format = tournament ? getFormat(tournament) : null
  const individual = format ? isIndividual(format) : false
  const universal = format != null && usesUniversalScoring(format)
  const zoned = !format || usesZones(format)
  const zonesOnly = Boolean(tournament?.draw_zones_only)
  const [entryId, setEntryId] = useState<string | null>(null)
  const [rosterMemberId, setRosterMemberId] = useState<string | null>(null)
  const [miniTourId, setMiniTourId] = useState<string | null>(null)
  const [weight, setWeight] = useState<number | string>(1000)
  const [logFilter, setLogFilter] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editWeight, setEditWeight] = useState<number | string>('')
  const [exporting, setExporting] = useState<string | null>(null)

  const individualResults = useMemo(() => {
    if (!tournament || (!individual && !universal)) return null
    const results = computeResults({ tournament, entries, catches, miniTours, draws, protocol })
    return results.engine === 'individual' ? results : null
  }, [tournament, individual, universal, entries, catches, miniTours, draws, protocol])

  async function runExport(kind: ExportStandingKind, formatKind: 'pdf' | 'xlsx') {
    if (!tournament || !individualResults) return
    const key = `${kind}-${formatKind}`
    setExporting(key)
    try {
      const meta = buildExportMeta(tournament, kind)
      const tourNumbers = universal ? format?.structure.tours.map((tour) => tour.number) : undefined
      const table =
        kind === 'team'
          ? buildTeamExportTable(individualResults.teams, meta, tourNumbers)
          : buildAthleteExportTable(
              kind === 'juniors' ? individualResults.juniors : individualResults.athletes,
              meta,
              tourNumbers,
              zoned,
            )
      if (formatKind === 'pdf') await downloadPdf(table)
      else await downloadXlsx(table)
    } catch (error) {
      notifications.show({
        color: 'red',
        title: 'Выгрузка не удалась',
        message: error instanceof Error ? error.message : 'Неизвестная ошибка',
      })
    } finally {
      setExporting(null)
    }
  }

  const entryById = useMemo(() => new Map(entries.map((e) => [e.id, e])), [entries])
  const miniById = useMemo(() => new Map(miniTours.map((m) => [m.id, m])), [miniTours])
  const athleteOptions = useMemo(
    () =>
      entries.flatMap((entry) =>
        (entry.roster ?? [])
          .filter((m) => m.role === 'athlete')
          .map((m) => ({
            value: m.id,
            label: `${m.full_name_snapshot} · ${entryTeamColumn(entry)}`,
            entryId: entry.id,
          })),
      ),
    [entries],
  )

  const revisionsByCatch = useMemo(() => {
    const map = new Map<string, CatchRevision[]>()
    for (const revision of revisions) {
      if (!revision.catch_id) continue
      const list = map.get(revision.catch_id) ?? []
      list.push(revision)
      map.set(revision.catch_id, list)
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.created_at.localeCompare(b.created_at))
    }
    return map
  }, [revisions])

  const invalidateCatches = async () => {
    if (tournament) {
      await queryClient.invalidateQueries({ queryKey: tournamentKeys.catches(tournament.id) })
      await queryClient.invalidateQueries({ queryKey: tournamentKeys.revisions(tournament.id) })
    }
  }

  const addMutation = useMutation({
    mutationFn: () => {
      const resolvedEntryId = individual
        ? athleteOptions.find((a) => a.value === rosterMemberId)?.entryId
        : entryId
      if (!resolvedEntryId) throw new Error('Не выбран участник')
      return addCatch({
        entryId: resolvedEntryId,
        miniTourId: miniTourId!,
        weightGrams: Number(weight),
        userId: user!.id,
        tournamentId: tournament!.id,
        rosterMemberId: individual ? rosterMemberId : null,
      })
    },
    onSuccess: invalidateCatches,
  })

  const delMutation = useMutation({
    mutationFn: (id: string) => deleteCatch(id),
    onSuccess: async () => {
      setEditingId(null)
      await invalidateCatches()
    },
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, grams }: { id: string; grams: number }) => updateCatchWeight(id, grams),
    onSuccess: async () => {
      setEditingId(null)
      await invalidateCatches()
    },
  })

  const selectedEntryId = individual
    ? athleteOptions.find((a) => a.value === rosterMemberId)?.entryId
    : entryId
  const selectedEntry = entries.find((e) => e.id === selectedEntryId)

  const miniTourOptions = useMemo(
    () =>
      miniTours.map((m) => ({
        value: m.id,
        label: individual || !zoned
          ? `Тур ${m.tour_number} · МТ ${m.mini_number}`
          : miniTourLabel(selectedEntry, m),
      })),
    [miniTours, selectedEntry, individual, zoned],
  )

  const logRows = useMemo(() => {
    const needle = logFilter.trim().toLocaleLowerCase('ru')
    return catches
      .map((c) => {
        const entry = entryById.get(c.entry_id)
        const mini = miniById.get(c.mini_tour_id)
        const member = findMember(entry, c.roster_member_id)
        const draw = zoned ? findDraw(draws, c.roster_member_id, mini) : undefined
        const judge = authorName(authors, c.created_by)
        return { catch: c, entry, mini, member, draw, judge }
      })
      .filter(({ entry, member, judge, mini, draw }) => {
        if (!needle) return true
        const haystack = [
          entry ? entryTeamName(entry) : '',
          member?.full_name_snapshot ?? '',
          judge,
          mini ? `${mini.tour_number} ${mini.mini_number}` : '',
          draw?.zone ?? '',
          draw ? String(draw.sector) : '',
          member?.is_junior ? 'юниор' : '',
        ]
          .join(' ')
          .toLocaleLowerCase('ru')
        return haystack.includes(needle)
      })
      .sort((a, b) => {
        const na = a.entry ? entryTeamName(a.entry) : ''
        const nb = b.entry ? entryTeamName(b.entry) : ''
        const byName = na.localeCompare(nb, 'ru')
        if (byName !== 0) return byName
        const athleteA = a.member?.full_name_snapshot ?? ''
        const athleteB = b.member?.full_name_snapshot ?? ''
        const byAthlete = athleteA.localeCompare(athleteB, 'ru')
        if (byAthlete !== 0) return byAthlete
        const ta = a.mini?.tour_number ?? 0
        const tb = b.mini?.tour_number ?? 0
        if (ta !== tb) return ta - tb
        const ma = a.mini?.mini_number ?? 0
        const mb = b.mini?.mini_number ?? 0
        if (ma !== mb) return ma - mb
        return a.catch.created_at.localeCompare(b.catch.created_at)
      })
  }, [catches, entryById, miniById, logFilter, draws, authors, zoned])

  const startEdit = (row: CatchRow) => {
    setEditingId(row.id)
    setEditWeight(row.weight_grams)
  }

  if (!tournament) {
    return (
      <EmptyState
        title="Нет турнира"
        description="Выберите турнир сверху, чтобы вести журнал уловов."
      />
    )
  }

  return (
    <Stack gap="lg" w="100%">
      <TourProtocolEditor tournament={tournament} />
      <PageHero
        title="Взвешивание"
        subtitle="Бумажные протоколы вносите в «Итоги тура». Подробные записи ведите в журнале."
      />

      {closed && (
        <Text size="sm" c="dimmed">
          Турнир завершён. Пульт закрыт, журнал можно править. Каждая правка остаётся в истории.
        </Text>
      )}

      {individualResults ? (
        <Stack gap="sm">
          <SectionTitle>Выгрузка итогов</SectionTitle>
          <Panel p="sm">
            <Stack gap="sm">
              {(
                [
                  { kind: 'team' as const, label: 'Командный', count: individualResults.teams.length },
                  {
                    kind: 'individual' as const,
                    label: 'Личный',
                    count: individualResults.athletes.length,
                  },
                  {
                    kind: 'juniors' as const,
                    label: 'Юниоры',
                    count: individualResults.juniors.length,
                  },
                ] as const
              ).filter((item) => individual || item.kind === 'team').map((item) => {
                const disabled = item.count === 0
                return (
                  <Group key={item.kind} justify="space-between" wrap="wrap" gap="xs">
                    <Text size="sm" fw={600}>
                      {item.label}
                      <Text span size="sm" c="dimmed" fw={400}>
                        {` · ${item.count}`}
                      </Text>
                    </Text>
                    <Group gap={6}>
                      <Button
                        size="xs"
                        variant="default"
                        leftSection={<IconFileTypePdf size={14} />}
                        disabled={disabled}
                        loading={exporting === `${item.kind}-pdf`}
                        onClick={() => void runExport(item.kind, 'pdf')}
                      >
                        PDF
                      </Button>
                      <Button
                        size="xs"
                        variant="default"
                        leftSection={<IconFileSpreadsheet size={14} />}
                        disabled={disabled}
                        loading={exporting === `${item.kind}-xlsx`}
                        onClick={() => void runExport(item.kind, 'xlsx')}
                      >
                        Excel
                      </Button>
                    </Group>
                  </Group>
                )
              })}
            </Stack>
          </Panel>
        </Stack>
      ) : null}

      <Panel>
        <Stack gap="md">
          {individual ? (
            <Select
              label="Спортсмен"
              data={athleteOptions}
              value={rosterMemberId}
              onChange={setRosterMemberId}
              searchable
            />
          ) : (
            <Select
              label="Команда"
              data={entries
                .slice()
                .sort((a, b) => entryTeamName(a).localeCompare(entryTeamName(b), 'ru'))
                .map((e) => ({ value: e.id, label: entryTeamName(e) }))}
              value={entryId}
              onChange={setEntryId}
              searchable
            />
          )}
          <Select
            label="Мини-тур"
            data={miniTourOptions}
            value={miniTourId}
            onChange={setMiniTourId}
            description={
              individual
                ? 'Вес пишется на спортсмена за выбранный мини-тур'
                : !zoned ? 'Вес пишется на команду за выбранный мини-тур' : selectedEntry
                  ? `Для этой команды: I тур — зона ${selectedEntry.start_zone ?? '—'}, II тур — зона ${oppositeZone(selectedEntry.start_zone) ?? '—'}`
                  : 'Выберите команду — в списке появится её зона'
            }
          />
          <NumberInput label="Вес, граммы (= баллы)" min={1} value={weight} onChange={setWeight} />
          <Button
            color="signal"
            size="lg"
            disabled={
              (individual ? !rosterMemberId : !entryId) || !miniTourId || !user || Number(weight) <= 0
            }
            loading={addMutation.isPending}
            onClick={() => addMutation.mutate()}
          >
            Записать улов
          </Button>
        </Stack>
      </Panel>

      <Stack gap="sm">
        <Group justify="space-between" align="flex-end" wrap="wrap">
          <SectionTitle>Журнал уловов ({catches.length})</SectionTitle>
          <TextInput
            placeholder="Команда, спортсмен, судья, зона…"
            leftSection={<IconSearch size={16} />}
            value={logFilter}
            onChange={(e) => setLogFilter(e.currentTarget.value)}
            maw={320}
            style={{ flex: 1 }}
          />
        </Group>
        {logFilter && (
          <Text size="xs" c="dimmed">
            Показано {logRows.length} из {catches.length}
          </Text>
        )}
        {(updateMutation.isError || delMutation.isError) && (
          <Text c="red" size="sm">
            {((updateMutation.error ?? delMutation.error) as Error).message}
          </Text>
        )}
        {catches.length === 0 ? (
          <EmptyState title="Записей пока нет" description="Добавьте улов формой выше." />
        ) : (
          <Panel p={0}>
            <Table.ScrollContainer minWidth={980}>
              <Table withColumnBorders className="pc-scoreboard-table">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Участник</Table.Th>
                    <Table.Th>Команда</Table.Th>
                    <Table.Th>Слот</Table.Th>
                    <Table.Th ta="right">Вес, г</Table.Th>
                    <Table.Th>Судья</Table.Th>
                    <Table.Th>Когда</Table.Th>
                    <Table.Th w={160} />
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {logRows.map(({ catch: c, entry, mini, member, draw, judge }) => {
                    const isEditing = editingId === c.id
                    const history = revisionsByCatch.get(c.id) ?? []
                    const teamLabel = entry ? entryTeamName(entry) : c.entry_id.slice(0, 8)
                    const rosterFallback =
                      !individual && entry
                        ? (entry.roster ?? [])
                            .filter((m) => m.role === 'athlete')
                            .map((m) => m.full_name_snapshot)
                            .join(', ')
                        : null
                    return (
                      <Fragment key={c.id}>
                        <Table.Tr>
                          <Table.Td>
                            {member ? (
                              <Group gap={6} wrap="nowrap">
                                <Text size="sm" fw={600}>
                                  {member.full_name_snapshot}
                                </Text>
                                {member.is_junior ? (
                                  <Badge size="xs" color="teal" variant="light">
                                    Юн.
                                  </Badge>
                                ) : null}
                              </Group>
                            ) : (
                              <Text size="sm" c="dimmed">
                                {rosterFallback || (individual ? 'Спортсмен не найден' : 'Команда')}
                              </Text>
                            )}
                            {history.length > 0 ? (
                              <Stack gap={2} mt={4}>
                                {history.map((revision) => (
                                  <Text key={revision.id} size="xs" c="dimmed">
                                    {revisionActionLabel(revision.action)}{' '}
                                    {revision.weight_grams.toLocaleString('ru-RU')} г ·{' '}
                                    {authorName(authors, revision.actor_id)} ·{' '}
                                    {formatLogTime(revision.created_at)}
                                  </Text>
                                ))}
                              </Stack>
                            ) : null}
                          </Table.Td>
                          <Table.Td>
                            <Text size="sm">{teamLabel}</Text>
                            {entry?.quota ? (
                              <Text size="xs" c="dimmed">
                                {entry.quota === 'prize'
                                  ? 'призовая'
                                  : entry.quota === 'org'
                                    ? 'орг.'
                                    : 'открытая'}
                              </Text>
                            ) : null}
                          </Table.Td>
                          <Table.Td>
                            <Text size="sm">
                              {slotLabel(entry, mini, draw, zonesOnly, individual, zoned)}
                            </Text>
                          </Table.Td>
                          <Table.Td ta="right" className="pc-num">
                            {isEditing ? (
                              <NumberInput
                                min={1}
                                size="xs"
                                value={editWeight}
                                onChange={setEditWeight}
                                w={100}
                                ml="auto"
                              />
                            ) : (
                              c.weight_grams
                            )}
                          </Table.Td>
                          <Table.Td>
                            <Text size="sm">{judge}</Text>
                          </Table.Td>
                          <Table.Td>
                            <Text size="xs" c="dimmed">
                              {formatLogTime(c.created_at)}
                            </Text>
                          </Table.Td>
                          <Table.Td>
                            <Group gap={4} justify="flex-end" wrap="nowrap">
                              {isEditing ? (
                                <>
                                  <Button
                                    size="compact-xs"
                                    color="signal"
                                    loading={updateMutation.isPending}
                                    disabled={Number(editWeight) <= 0}
                                    onClick={() =>
                                      updateMutation.mutate({ id: c.id, grams: Number(editWeight) })
                                    }
                                  >
                                    OK
                                  </Button>
                                  <Button
                                    size="compact-xs"
                                    variant="subtle"
                                    onClick={() => setEditingId(null)}
                                  >
                                    Отмена
                                  </Button>
                                </>
                              ) : (
                                <>
                                  <Button
                                    size="compact-xs"
                                    variant="subtle"
                                    color="signal"
                                    onClick={() => startEdit(c)}
                                  >
                                    Изменить
                                  </Button>
                                  <Button
                                    size="compact-xs"
                                    color="red"
                                    variant="subtle"
                                    loading={delMutation.isPending && delMutation.variables === c.id}
                                    onClick={() => {
                                      const who = member?.full_name_snapshot ?? teamLabel
                                      if (
                                        !window.confirm(
                                          `Удалить улов «${who}» (${c.weight_grams} г)?`,
                                        )
                                      ) {
                                        return
                                      }
                                      delMutation.mutate(c.id)
                                    }}
                                  >
                                    Удалить
                                  </Button>
                                </>
                              )}
                            </Group>
                          </Table.Td>
                        </Table.Tr>
                      </Fragment>
                    )
                  })}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          </Panel>
        )}
      </Stack>
    </Stack>
  )
}
