import { useMemo, useState } from 'react'
import { ActionIcon, Button, Group, Stack, Text, TextInput } from '@mantine/core'
import { IconCheck, IconChevronRight, IconDots, IconSearch, IconX } from '@tabler/icons-react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../features/auth/AuthProvider'
import { canManageTournament } from '../../features/auth/permissions'
import { isZoneWeighingCompleted, setZoneWeighingCompleted } from '../../features/tournament/api'
import { getFormat, isAthleteCatch, speciesEnabled, tourNumbers, zoneCodes } from '../../features/tournament/formats'
import {
  tournamentKeys, useAthleteDraws, useCatches, useEntries, useMiniTours, useRefreshTournament,
  useSegments, useTournament, useZoneJudges,
} from '../../features/tournament/hooks'
import { useTournamentDayClosed } from '../../features/tournament/useTournamentDayClosed'
import {
  clockWeighSlot, getCurrentPhase, isFishingComplete, previousFishingSlot, resolveMapWindow,
  resolveWeighTarget, tourNumberFromPhase, type FishingSlot,
} from '../../features/tournament/schedule'
import { useNow } from '../../features/tournament/useNow'
import type { CatchRow, MiniTour, Tournament, ZoneCode } from '../../features/tournament/types'
import { EmptyState } from '../../ui'
import { JudgeJournal } from './JudgeJournal'
import { JudgeSettings } from './JudgeSettings'
import { WeightNumpad } from './WeightNumpad'
import { useWeighing } from './useWeighing'
import {
  describeCatch, grams, matchesSearch, miniTitle, miniWeight, subjectDetail, subjectsForMini,
  tourTitle, zoneJournal, type ZoneData,
} from './weighing'

type Props = {
  tournament: Tournament
  assignedZone: ZoneCode | null
  options: { value: string; label: string }[]
  pickTournament: (id: string) => void
}

function miniForSlot(minis: MiniTour[], slot: FishingSlot | null) {
  return slot
    ? minis.find((m) => m.tour_number === slot.tour && m.mini_number === slot.mini) ?? null : null
}

function useZoneRows(
  data: ZoneData, minis: MiniTour[], tour: number, currentId: string | undefined, catches: CatchRow[],
) {
  const individual = isAthleteCatch(data.format)
  return useMemo(() => {
    const tourMinis = minis.filter((m) => m.tour_number === tour)
      .sort((a, b) => a.mini_number - b.mini_number)
    const groups = zoneJournal(data, tourMinis, catches)
    const mini = tourMinis.find((m) => m.id === currentId)
    const rows = mini ? subjectsForMini(data, mini).map((subject) => ({
      subject,
      // Preserve the original weight scopes: athletes per mini-tour, teams per tour.
      weight: individual ? miniWeight(subject, mini, catches) : groups.get(subject.id)?.weight ?? 0,
    })) : []
    return { groups, rows, tourMinis }
  }, [data, minis, tour, currentId, individual, catches])
}

export function JudgeBoard({ tournament, assignedZone, options, pickTournament }: Props) {
  const { user, role } = useAuth()
  const id = tournament.id
  const client = useQueryClient()
  const card = useTournament(id)
  const active = card.data ?? tournament
  const format = useMemo(() => getFormat(active), [active])
  const individual = isAthleteCatch(format)
  const closed = useTournamentDayClosed(active)
  const now = useNow()
  const entries = useEntries(id)
  const toursQuery = useMiniTours(id)
  const catchQuery = useCatches(id)
  const schedule = useSegments(id)
  const judges = useZoneJudges(id)
  const draws = useAthleteDraws(individual ? id : undefined)
  const { refresh, isFetching: refreshing } = useRefreshTournament(id)
  const { data: segments = [] } = schedule
  const minis = useMemo(() => toursQuery.data ?? [], [toursQuery.data])
  const { data: catches = [] } = catchQuery
  const [pickedZone, setPickedZone] = useState<ZoneCode | null>(null)
  const assigned = assignedZone ?? judges.data?.find((judge) => judge.user_id === user?.id)?.zone
  const zones = assigned ? [assigned] : canManageTournament(role) ? zoneCodes(format) as ZoneCode[] : []
  const zone = pickedZone && zones.includes(pickedZone) ? pickedZone : zones[0]
  const [settings, setSettings] = useState(false)
  const [panel, setPanel] = useState<'list' | 'journal'>('list')
  const [search, setSearch] = useState('')

  const phase = getCurrentPhase(active, segments, now)
  const mapWindow = resolveMapWindow(active, segments, now)
  const fishingDone = isFishingComplete(active, segments, now)
  const weighingDone = isZoneWeighingCompleted(judges.data ?? [], zone)
  const slot = clockWeighSlot(mapWindow, segments, phase.kind)
  const clockKey = `${slot?.tour}:${slot?.mini}`
  const [override, setOverride] = useState<{ clock: string; tour: number; back: boolean } | null>(null)
  const manual = override?.clock === clockKey ? override : null
  const automaticTour = slot?.tour ?? tourNumberFromPhase(phase) ?? tourNumbers(format)[0] ?? 1
  const selectedTour = manual?.tour ?? automaticTour
  const target = resolveWeighTarget({
    window: mapWindow, segments, phaseKind: phase.kind, selectedTour, stepBack: manual?.back ?? false,
  })
  const current = miniForSlot(minis, target.slot)
  const previous = !manual?.back && target.slot ? miniForSlot(minis, previousFishingSlot(target.slot, segments)) : null
  const automatic = miniForSlot(minis, slot)
  const minutes = phase.endsAtEffective && ['active', 'gap'].includes(phase.kind)
    ? Math.max(0, Math.ceil((phase.endsAtEffective.getTime() - now.getTime()) / 60_000)) : null

  const required = [entries, toursQuery, schedule, judges, ...(individual ? [draws] : [])]
  const loadError = required.some((query) => query.isError) || card.isError || catchQuery.isError
  const finish = useMutation({
    mutationFn: () => setZoneWeighingCompleted({ tournamentId: id, zone, completed: !weighingDone }),
    onSuccess: () => client.invalidateQueries({ queryKey: tournamentKeys.zoneJudges(id) }),
  })
  const blockedReason = closed ? 'Турнир завершён. Запись закрыта.'
    : weighingDone ? 'Взвешивание зоны завершено.'
    : finish.isPending ? 'Меняется статус взвешивания…'
    : loadError ? 'Не удалось обновить данные. Проверьте соединение.' : null

  const weighing = useWeighing({
    tournamentId: id, userId: user!.id, minFishWeight: format.catch.minFishWeightG,
    blockedReason,
    showJournal: () => {
      setPanel('journal')
      window.scrollTo(0, 0)
    },
  })
  const { check, receipt, target: editing } = weighing
  const locked = Boolean(blockedReason || check)
  const tour = check?.input.mini.tour_number ?? current?.tour_number ?? selectedTour
  const data = useMemo(() => ({
    format, zone, zonesOnly: active.draw_zones_only || format.draw.zonesOnly,
    entries: entries.data ?? [], draws: draws.data ?? [],
  }), [format, zone, active.draw_zones_only, entries.data, draws.data])
  const { groups, rows, tourMinis } = useZoneRows(data, minis, tour, current?.id, catches)
  const weighed = rows.filter((item) => item.weight > 0).length
  const visible = rows.filter((item) => matchesSearch(item.subject, search))
  const validEdit = editing && editing.zone === zone && minis.some((m) => m.id === editing.mini.id)
    && subjectsForMini(data, editing.mini).some((s) =>
      s.id === editing.subject.id && s.entryId === editing.subject.entryId && s.memberId === editing.subject.memberId)
  const refreshBoard = () => {
    void refresh()
    void judges.refetch()
    void entries.refetch()
    if (individual) void draws.refetch()
  }

  if (required.some((query) => query.isPending) || catchQuery.isPending || card.isPending) {
    return <Text ta="center" p="lg" c="dimmed">Загрузка зоны…</Text>
  }
  if (!zone) {
    return <EmptyState title="Пульт судьи" description="Попросите организатора назначить вас на зону турнира." />
  }

  const context = [
    active.schedule_paused_at ? 'Пауза' : null,
    active.schedule_delay_minutes > 0 ? `Сдвиг +${active.schedule_delay_minutes} мин` : null,
    mapWindow.state === 'moving' ? mapWindow.label : null,
    fishingDone && !closed && !weighingDone ? 'Ловля окончена' : null,
  ].filter(Boolean).join(' · ')
  const heading = current ? miniTitle(current) : tourTitle(tour)

  return (
    <main className="pc-judge-console">
      <header className="pc-judge-header">
        <Group align="center" gap="xs" wrap="nowrap">
          <div className="pc-judge-grow">
            <Text size="xs" fw={600} c="dimmed" lineClamp={1}>{active.name}</Text>
            <h1>Зона {zone} · {check ? miniTitle(check.input.mini) : heading}</h1>
          </div>
          {minutes != null && !active.schedule_paused_at && !closed && !fishingDone && !manual && !check && (
            <span className="pc-judge-time pc-tabular">{minutes} мин</span>
          )}
          <ActionIcon size={44} variant="default" aria-label="Настройки пульта"
            disabled={!!check || finish.isPending} onClick={() => setSettings(true)}>
            <IconDots size={22} />
          </ActionIcon>
        </Group>
        {context && <Text size="sm" fw={600}>{context}</Text>}
        {manual && !check && (
          <button type="button" className="pc-judge-previous" onClick={() => setOverride(null)}>
            {manual.back ? 'Предыдущий МТ' : 'Тур выбран вручную'} · Вернуться к расписанию
          </button>
        )}
        {blockedReason ? (
          <Group gap="xs" role="status">
            <Text size="sm" fw={600}>{blockedReason}</Text>
            {loadError && <Button variant="default" size="sm" onClick={refreshBoard}>Обновить</Button>}
          </Group>
        ) : !current && !check && (
          <Text size="sm">{mapWindow.label} · Сейчас нет мини-тура для записи</Text>
        )}
        {finish.isError && <Text role="alert" size="sm" c="red">{finish.error.message}</Text>}
        <div className="pc-judge-tabs" role="group" aria-label="Разделы пульта">
          <button type="button" aria-pressed={panel === 'list'} disabled={!!check}
            onClick={() => { setPanel('list'); window.scrollTo(0, 0) }}>
            {individual ? 'Спортсмены' : 'Команды'} <span className="pc-tabular">{weighed}/{rows.length}</span>
          </button>
          <button type="button" aria-pressed={panel === 'journal'}
            onClick={() => { setPanel('journal'); window.scrollTo(0, 0) }}>Журнал</button>
        </div>
        {panel === 'list' && (
          <TextInput
            placeholder={individual ? 'Поиск спортсмена' : 'Поиск команды'}
            aria-label={individual ? 'Поиск спортсмена' : 'Поиск команды'}
            size="md" leftSection={<IconSearch size={19} />}
            rightSection={search ? (
              <ActionIcon color="gray" variant="subtle" aria-label="Очистить поиск" onClick={() => setSearch('')}>
                <IconX size={18} />
              </ActionIcon>
            ) : null}
            value={search}
            onChange={(event) => {
              setSearch(event.currentTarget.value)
              window.scrollTo(0, 0)
            }}
          />
        )}
      </header>

      {check && (
        <Stack className="pc-judge-check" gap="xs" role="alert">
          <Text fw={700}>Сохранение не подтверждено</Text>
          <Text size="sm">{describeCatch(check.input)}</Text>
          <Text size="sm">
            {check.state === 'checking' ? 'Обновляем журнал…'
              : check.state === 'match' ? 'Похожая запись найдена. Сверьте её, не вводите повторно.'
              : check.state === 'unavailable' ? 'Нет свежих данных. Не записывайте вес повторно.'
              : 'Сверьте журнал. Введите вес заново только если записи действительно нет.'}
          </Text>
          <Group gap="xs">
            <Button size="sm" loading={check.state === 'checking'} variant="default" onClick={weighing.checkAgain}>
              Обновить журнал
            </Button>
            {(check.state === 'match' || check.state === 'review') && (
              <Button size="sm" onClick={weighing.dismissCheck}>Проверил</Button>
            )}
          </Group>
        </Stack>
      )}

      {panel === 'list' ? (
        <section aria-label="Список зоны">
          <div className="pc-judge-caption">
            <span>{individual ? 'Спортсмен' : 'Команда'}</span>
            <span>{individual ? 'Вес за МТ' : 'Вес за тур'}</span>
          </div>
          <div className="pc-judge-list">
            {!visible.length && (
              <Text c="dimmed" size="sm" ta="center" p="lg">
                {search ? 'Ничего не найдено' : !current ? 'Нет активного мини-тура'
                  : individual ? 'Нет спортсменов в этой зоне' : 'Нет команд в этой зоне'}
              </Text>
            )}
            {visible.map(({ subject, weight }) => (
              <button
                type="button"
                key={subject.id} className="pc-judge-team-btn" disabled={locked}
                onClick={() => current && weighing.open({ subject, mini: current, zone, manual: false })}
              >
                <span className="pc-judge-grow">
                  <strong>{subject.name}</strong>
                  {subjectDetail(subject) && <small>{subjectDetail(subject)}</small>}
                </span>
                <span className="pc-tabular">{weight ? grams(weight) : '—'}</span>
                {!locked && <IconChevronRight size={17} aria-hidden="true" />}
              </button>
            ))}
          </div>
        </section>
      ) : (
        <JudgeJournal
          key={`${zone}:${tour}`} tournamentId={id} individual={individual} zone={zone}
          tour={tour} minis={tourMinis} current={current} catches={catches} groups={groups}
          subjects={(mini: MiniTour) => subjectsForMini(data, mini)}
          locked={locked} onWeigh={weighing.open}
        />
      )}

      {settings && (
        <JudgeSettings
          onClose={() => setSettings(false)} tournament={active} options={options} pickTournament={pickTournament}
          zones={zones} zone={zone} pickZone={(next) => { setPickedZone(next); setSearch('') }}
          tours={tourNumbers(format)} tour={tour}
          autoLabel={manual && automatic ? miniTitle(automatic) : null}
          pickTour={(next) => {
            setOverride(next && next !== automaticTour ? { clock: clockKey, tour: next, back: false } : null)
            setSearch('')
          }}
          previousLabel={!locked && previous ? miniTitle(previous) : null}
          choosePrevious={() => {
            setOverride({ clock: clockKey, tour: selectedTour, back: true })
            setPanel('list')
            setSearch('')
          }}
          refresh={refreshBoard} refreshing={refreshing} weighingDone={weighingDone}
          finish={fishingDone && !closed && !loadError ? () => finish.mutate() : null}
        />
      )}

      {editing && (
        <WeightNumpad
          target={editing}
          recordedGrams={miniWeight(editing.subject, editing.mini, catches)}
          species={speciesEnabled(format) ? format.catch.species.list : null}
          minFishWeight={format.catch.minFishWeightG}
          changedSlot={!editing.manual && current?.id !== editing.mini.id}
          blockedReason={blockedReason ?? (!validEdit ? 'Назначение изменилось. Откройте список заново.' : null)}
          saving={weighing.saving} onSave={weighing.submit} onClose={weighing.close}
        />
      )}
      {receipt && (
        <div className="pc-judge-receipt" role="status">
          <IconCheck size={23} aria-hidden="true" />
          <div className="pc-judge-grow"><strong>Записано</strong><div>{receipt}</div></div>
        </div>
      )}
    </main>
  )
}
