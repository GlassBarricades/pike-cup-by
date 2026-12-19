import { useEffect, useMemo, useState } from 'react'
import { Button, Checkbox, Group, NumberInput, Select, Stack, Text, TextInput } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../../features/auth/AuthProvider'
import { canManageRoles } from '../../features/auth/permissions'
import {
  createTournament,
  deleteTournament,
  fetchTournamentRulesContent,
  replaceScheduleFromFormat,
  restartTournament,
  updateScheduleOps,
  updateTournamentMeta,
} from '../../features/tournament/api'
import { formatTournamentDate } from '../../features/tournament/date'
import {
  invalidateTournamentCard,
  invalidateTournamentLists,
  tournamentKeys,
  useCatches,
  useDefaultLeague,
  useLeagues,
  useSegments,
} from '../../features/tournament/hooks'
import { getCompetitionStage, getCurrentPhase } from '../../features/tournament/schedule'
import type {
  ScheduleSegment,
  Tournament,
  TournamentMapMode,
  TournamentStatus,
} from '../../features/tournament/types'
import { useStaffTournament } from '../../features/tournament/StaffTournamentContext'
import { useTournamentDayClosed } from '../../features/tournament/useTournamentDayClosed'
import { useNow } from '../../features/tournament/useNow'
import { ClosedDayNotice, PageHero, Panel, PhaseClock, SectionTitle, StageBadge, TabsBar, Timeline } from '../../ui'
import { DrawSlipsPanel } from './DrawSlipsPanel'
import { FormatEditPanel } from './FormatEditPanel'
import { JudgesScreen } from './JudgesScreen'
import { RulesEditScreen } from './RulesEditScreen'
import { ScheduleEditor } from './ScheduleEditor'
import { VenueMapEditor } from './VenueMapEditor'
import { useFormatPresets } from '../../features/formatPresets'
import {
  BOOR_INDIVIDUAL_TEAM_FORMAT,
  cloneFormat,
  defaultFormatForLeague,
  FORMAT_PRESETS,
  mergeFormatPresetSelectOptions,
  getFormat,
  legacyDrawMode,
  type TournamentFormat,
} from '../../features/tournament/formats'
import { fishingScheduleReady } from '../../features/tournament/scheduleEdit'

const statusOptions = [
  { value: 'draft', label: 'Черновик' },
  { value: 'published', label: 'Опубликован' },
  { value: 'live', label: 'Идёт' },
  { value: 'finished', label: 'Завершён (архив)' },
]

const createStatusOptions = [
  { value: 'published', label: 'Опубликован (актуальный)' },
  { value: 'draft', label: 'Черновик' },
  { value: 'live', label: 'Идёт' },
  { value: 'finished', label: 'Завершён (архив)' },
]

const FESTIVAL_VALUE = '__festival__'

export function TournamentScreen() {
  const { role } = useAuth()
  const isAdmin = canManageRoles(role)
  const { selected, setSelectedId, tournaments, loading } = useStaffTournament()
  const [searchParams, setSearchParams] = useSearchParams()
  const creating = searchParams.get('create') === '1' || (!loading && !selected)
  const { data: segments = [], isSuccess: segmentsReady } = useSegments(creating ? undefined : selected?.id)
  const now = useNow(15_000)
  const [name, setName] = useState('')
  const [location, setLocation] = useState('')
  const [eventDate, setEventDate] = useState('')
  const [status, setStatus] = useState<TournamentStatus>('published')
  const [organizers, setOrganizers] = useState('')
  const [zeroPlacePlusOne, setZeroPlacePlusOne] = useState(true)
  const [mapMode, setMapMode] = useState<TournamentMapMode>('schematic')
  const [drawZonesOnly, setDrawZonesOnly] = useState(false)
  /** FESTIVAL_VALUE = фестиваль */
  const [leagueId, setLeagueId] = useState<string>(FESTIVAL_VALUE)
  const { data: leagues = [] } = useLeagues()

  const queryClient = useQueryClient()

  const leagueSelectData = [
    { value: FESTIVAL_VALUE, label: 'Фестиваль (без лиги)' },
    ...leagues.map((league) => ({ value: league.id, label: league.name })),
  ]

  const openCreate = () => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.set('create', '1')
        next.delete('tab')
        return next
      },
      { replace: false },
    )
  }

  const closeCreate = () => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.delete('create')
        return next
      },
      { replace: true },
    )
  }

  useEffect(() => {
    if (!selected) return
    setName(selected.name)
    setLocation(selected.location)
    setEventDate(selected.event_date)
    setStatus(selected.status)
    setOrganizers(selected.organizers.join(', '))
    setZeroPlacePlusOne(selected.zero_place_is_group_size_plus_one !== false)
    setMapMode(selected.map_mode === 'geo' ? 'geo' : 'schematic')
    setDrawZonesOnly(Boolean(selected.draw_zones_only))
    setLeagueId(selected.league_id ?? FESTIVAL_VALUE)
  }, [selected])

  const saveMutation = useMutation({
    mutationFn: () =>
      updateTournamentMeta(selected!.id, {
        name,
        location,
        event_date: eventDate,
        status,
        league_id: leagueId === FESTIVAL_VALUE ? null : leagueId,
        organizers: organizers
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        zero_place_is_group_size_plus_one: zeroPlacePlusOne,
        map_mode: mapMode,
        draw_zones_only: drawZonesOnly,
      }),
    onSuccess: async () => {
      await invalidateTournamentLists(queryClient)
      if (selected) {
        await invalidateTournamentCard(queryClient, selected.id)
      }
    },
  })

  const restartMutation = useMutation({
    mutationFn: () => restartTournament(selected!.id, eventDate),
    onSuccess: async () => {
      setStatus('live')
      const id = selected?.id
      await invalidateTournamentLists(queryClient)
      if (id) {
        await invalidateTournamentCard(queryClient, id)
        await queryClient.invalidateQueries({ queryKey: tournamentKeys.segments(id) })
        await queryClient.invalidateQueries({ queryKey: tournamentKeys.miniTours(id) })
        await queryClient.invalidateQueries({ queryKey: tournamentKeys.catches(id) })
      }
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (tournamentId: string) => deleteTournament(tournamentId),
    onSuccess: async (_data, tournamentId) => {
      const next = tournaments.find((tournament) => tournament.id !== tournamentId)
      setSelectedId(next?.id ?? null)
      await invalidateTournamentLists(queryClient)
      queryClient.removeQueries({ queryKey: ['tournament', tournamentId] })
    },
  })

  if (loading && !selected && searchParams.get('create') !== '1') {
    return (
      <Text c="dimmed" size="sm">
        Загрузка турниров…
      </Text>
    )
  }

  if (creating) {
    return (
      <CreateTournamentForm
        tournaments={tournaments}
        canCancel={Boolean(selected)}
        onCancel={closeCreate}
        onCreated={(id) => {
          setSelectedId(id)
          closeCreate()
        }}
      />
    )
  }

  if (!selected) {
    return null
  }

  const stage =
    selected.status === 'finished' || segmentsReady
      ? getCompetitionStage(selected, segments, now)
      : null

  return (
    <Stack gap="lg">
      <PageHero
        title={selected.name}
        subtitle={`${formatTournamentDate(selected.event_date)} · ${selected.location}`}
        badge={stage ? <StageBadge stage={stage} /> : undefined}
        actions={
          <Button variant="outline" color="signal" size="sm" onClick={openCreate}>
            Создать турнир
          </Button>
        }
        mb={0}
      />

      <TabsBar
        tabs={[
          { value: 'card', label: 'Карточка' },
          { value: 'format', label: 'Формат' },
          { value: 'venue', label: 'Площадка' },
          { value: 'slips', label: 'Бумажки' },
          { value: 'rules', label: 'Регламент' },
          { value: 'schedule', label: 'Расписание' },
          { value: 'judges', label: 'Судьи' },
        ]}
        defaultTab="card"
      >
        {(active) =>
          active === 'format' ? (
            <FormatEditPanel tournament={selected} />
          ) : active === 'venue' ? (
            <VenueMapEditor tournament={selected} />
          ) : active === 'slips' ? (
            <DrawSlipsPanel tournament={selected} />
          ) : active === 'rules' ? (
            <RulesEditScreen embedded />
          ) : active === 'schedule' ? (
            <ScheduleTab tournament={selected} segments={segments} ready={segmentsReady} />
          ) : active === 'judges' ? (
            <JudgesScreen embedded />
          ) : (
            <Stack gap="md">
              <Panel>
                <Stack gap="md">
                  <TextInput label="Название" value={name} onChange={(e) => setName(e.currentTarget.value)} />
                  <TextInput
                    label="Дата"
                    type="date"
                    value={eventDate}
                    onChange={(e) => setEventDate(e.currentTarget.value)}
                  />
                  <TextInput label="Место" value={location} onChange={(e) => setLocation(e.currentTarget.value)} />
                  <Select
                    label="Лига"
                    description="Этап лиги или фестиваль вне сезона."
                    data={leagueSelectData}
                    value={leagueId}
                    onChange={(v) => setLeagueId(v ?? '')}
                    searchable
                  />
                  <TextInput
                    label="Оргкомитет (через запятую)"
                    value={organizers}
                    onChange={(e) => setOrganizers(e.currentTarget.value)}
                  />
                  <Select
                    label="Статус"
                    description="Регистрация, лайф и завершение дня считаются по расписанию. Здесь отмечают черновик и архив."
                    data={statusOptions}
                    value={status}
                    onChange={(v) => setStatus((v as TournamentStatus) ?? 'published')}
                  />
                  <Checkbox
                    label="Ноль улова = размер группы + 1"
                    description="Если выключено — ноль даёт место равное размеру группы"
                    checked={zeroPlacePlusOne}
                    onChange={(e) => setZeroPlacePlusOne(e.currentTarget.checked)}
                  />
                  <Select
                    label="Карта"
                    description="Схема озера PikeCup или настоящая карта OSM (точка сбора и зоны на вкладке «Площадка»)."
                    data={[
                      { value: 'schematic', label: 'Схема озера (как на PikeCup)' },
                      { value: 'geo', label: 'Настоящая карта (OSM)' },
                    ]}
                    value={mapMode}
                    onChange={(v) => setMapMode(v === 'geo' ? 'geo' : 'schematic')}
                  />
                  {legacyDrawMode(getFormat(selected)) === 'per_athlete_sectors' ? (
                    <Checkbox
                      label="Жеребьёвка только по зонам"
                      description="Без бумажек и секторов: участник тянет A/B, напарник автоматически получает другую зону."
                      checked={drawZonesOnly}
                      onChange={(e) => setDrawZonesOnly(e.currentTarget.checked)}
                    />
                  ) : null}
                  <Button color="signal" loading={saveMutation.isPending} onClick={() => saveMutation.mutate()}>
                    Сохранить
                  </Button>
                  {saveMutation.isSuccess && (
                    <Text size="sm" c="dimmed">
                      Сохранено
                    </Text>
                  )}
                  {saveMutation.isError && (
                    <Text c="red" size="sm">
                      {(saveMutation.error as Error).message}
                    </Text>
                  )}
                </Stack>
              </Panel>

              {isAdmin && (
                <Panel>
                  <Stack gap="sm">
                    <Button
                      variant="light"
                      color="yellow"
                      disabled={!eventDate}
                      loading={restartMutation.isPending}
                      onClick={() => {
                        if (
                          !window.confirm(
                            `Перезапустить «${selected.name}» на ${eventDate}? Расписание переедет на эту дату, сдвиг и пауза сбросятся, уловы сотрутся, статус станет «Идёт». Заявки и бумажки останутся.`,
                          )
                        ) {
                          return
                        }
                        restartMutation.mutate()
                      }}
                    >
                      Перезапустить турнир
                    </Button>
                    <Text size="xs" c="dimmed">
                      Для отладки. Кнопка видна только администратору.
                    </Text>
                    {restartMutation.isError && (
                      <Text c="red" size="sm">
                        {(restartMutation.error as Error).message}
                      </Text>
                    )}
                  </Stack>
                </Panel>
              )}

              <Panel>
                <Stack gap="sm">
                  <Button
                    color="red"
                    variant="light"
                    loading={deleteMutation.isPending}
                    onClick={() => {
                      if (
                        !window.confirm(
                          `Удалить турнир «${selected.name}»? Заявки, составы, уловы, расписание, судьи зон и регламент этого турнира будут стёрты. Справочник команд, спортсменов и бумажек останется.`,
                        )
                      ) {
                        return
                      }
                      deleteMutation.mutate(selected.id)
                    }}
                  >
                    Удалить турнир
                  </Button>
                  {deleteMutation.isError && (
                    <Text c="red" size="sm">
                      {(deleteMutation.error as Error).message}
                    </Text>
                  )}
                </Stack>
              </Panel>
            </Stack>
          )
        }
      </TabsBar>
    </Stack>
  )
}

function CreateTournamentForm({
  tournaments,
  canCancel,
  onCancel,
  onCreated,
}: {
  tournaments: Tournament[]
  canCancel: boolean
  onCancel: () => void
  onCreated: (id: string) => void
}) {
  const queryClient = useQueryClient()
  const { data: leagues = [] } = useLeagues()
  const { data: defaultLeague } = useDefaultLeague()
  const { data: dbPresets = [] } = useFormatPresets()
  const [newName, setNewName] = useState('Pike Cup in Belarus')
  const [newLocation, setNewLocation] = useState('озеро Повстынь')
  const [newDate, setNewDate] = useState('')
  const [newStatus, setNewStatus] = useState<TournamentStatus>('published')
  const [newOrganizers, setNewOrganizers] = useState('Артемчик Евгений, Зубко Сергей')
  const [withSchedule, setWithSchedule] = useState(true)
  const [copyRules, setCopyRules] = useState(true)
  const [newZeroPlacePlusOne, setNewZeroPlacePlusOne] = useState(true)
  /** null до загрузки default; FESTIVAL_VALUE = фестиваль */
  const [newLeagueId, setNewLeagueId] = useState<string | null>(null)
  const [format, setFormat] = useState<TournamentFormat>(BOOR_INDIVIDUAL_TEAM_FORMAT)
  const [formatPresetId, setFormatPresetId] = useState<string | null>(null)

  const formatSelectData = useMemo(
    () => mergeFormatPresetSelectOptions(dbPresets),
    [dbPresets],
  )

  useEffect(() => {
    if (newLeagueId !== null) return
    if (defaultLeague) setNewLeagueId(defaultLeague.id)
  }, [defaultLeague, newLeagueId])

  useEffect(() => {
    if (!newLeagueId || newLeagueId === FESTIVAL_VALUE) {
      setFormat(cloneFormat(BOOR_INDIVIDUAL_TEAM_FORMAT))
      setFormatPresetId(null)
      return
    }
    const league = leagues.find((row) => row.id === newLeagueId)
    if (league?.default_preset_id) {
      const preset = dbPresets.find((p) => p.id === league.default_preset_id)
      if (preset) {
        setFormat(cloneFormat(preset.format))
        setFormatPresetId(preset.id)
        return
      }
    }
    setFormat(defaultFormatForLeague(league ?? null))
    setFormatPresetId(null)
  }, [newLeagueId, leagues, dbPresets])

  const leagueSelectData = [
    { value: FESTIVAL_VALUE, label: 'Фестиваль (без лиги)' },
    ...leagues.map((league) => ({ value: league.id, label: league.name })),
  ]

  const applyFormatPreset = (id: string) => {
    const db = dbPresets.find((p) => p.id === id)
    if (db) {
      setFormat(cloneFormat(db.format))
      setFormatPresetId(db.id)
      return
    }
    const code = FORMAT_PRESETS.find((p) => p.id === id)
    if (code) {
      setFormat(cloneFormat(code.format))
      // Code preset id for Select; create only stores UUID when present in DB.
      setFormatPresetId(code.id)
    }
  }

  const createMutation = useMutation({
    mutationFn: async () => {
      let rulesSource: string | undefined
      if (copyRules && tournaments.length > 0) {
        for (const tournament of tournaments) {
          const text = await fetchTournamentRulesContent(tournament.id)
          if (text.trim().length > 40) {
            rulesSource = text
            break
          }
        }
      }
      const formatPayload: TournamentFormat = {
        ...format,
        scoring: {
          ...format.scoring,
          zeroPlace: newZeroPlacePlusOne ? 'group_size_plus_one' : 'group_size',
        },
      }
      return createTournament({
        name: newName,
        eventDate: newDate,
        location: newLocation,
        status: newStatus,
        leagueId: !newLeagueId || newLeagueId === FESTIVAL_VALUE ? null : newLeagueId,
        format: formatPayload,
        formatPresetId:
          formatPresetId && dbPresets.some((p) => p.id === formatPresetId) ? formatPresetId : null,
        organizers: newOrganizers
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        rulesContent: rulesSource,
        withDefaultSchedule: withSchedule,
        zeroPlaceIsGroupSizePlusOne: newZeroPlacePlusOne,
      })
    },
    onSuccess: async (created) => {
      await invalidateTournamentLists(queryClient)
      onCreated(created.id)
    },
  })

  return (
    <Stack gap="lg">
      <PageHero
        title="Новый турнир"
        subtitle="Заполните карточку — дальше заявки, зоны и судьи в разделах штаба."
        actions={
          canCancel ? (
            <Button variant="subtle" color="gray" size="sm" onClick={onCancel}>
              К текущему
            </Button>
          ) : undefined
        }
        mb={0}
      />

      <Panel>
        <Stack gap="md">
          <SectionTitle>Создать турнир</SectionTitle>
          <Text size="sm" c="dimmed">
            Для прошедших протоколов выберите статус «Завершён», затем добавьте заявки, зоны и веса в разделах штаба.
          </Text>
          <TextInput label="Название" value={newName} onChange={(e) => setNewName(e.currentTarget.value)} />
          <TextInput
            label="Дата"
            type="date"
            value={newDate}
            onChange={(e) => setNewDate(e.currentTarget.value)}
          />
          <TextInput
            label="Место"
            value={newLocation}
            onChange={(e) => setNewLocation(e.currentTarget.value)}
          />
          <Select
            label="Лига"
            description="Этап лиги или фестиваль вне сезона."
            data={leagueSelectData}
            value={newLeagueId ?? defaultLeague?.id ?? FESTIVAL_VALUE}
            onChange={(v) => setNewLeagueId(v ?? FESTIVAL_VALUE)}
            searchable
          />
          <Select
            label="Формат"
            data={formatSelectData}
            value={
              formatPresetId ??
              FORMAT_PRESETS.find((p) => JSON.stringify(p.format) === JSON.stringify(format))?.id ??
              null
            }
            onChange={(v) => v && applyFormatPreset(v)}
            searchable
            placeholder="Выберите формат"
          />
          <TextInput
            label="Оргкомитет (через запятую)"
            value={newOrganizers}
            onChange={(e) => setNewOrganizers(e.currentTarget.value)}
          />
          <Select
            label="Статус"
            data={createStatusOptions}
            value={newStatus}
            onChange={(v) => setNewStatus((v as TournamentStatus) ?? 'published')}
          />
          <Checkbox
            label="Создать типовое расписание и мини-туры"
            description="Шаблон зависит от выбранного формата."
            checked={withSchedule}
            onChange={(e) => setWithSchedule(e.currentTarget.checked)}
          />
          <Checkbox
            label="Скопировать регламент с существующего турнира"
            checked={copyRules}
            onChange={(e) => setCopyRules(e.currentTarget.checked)}
            disabled={tournaments.length === 0}
          />
          <Checkbox
            label="Ноль улова = размер группы + 1"
            description="Если выключено — ноль даёт место равное размеру группы"
            checked={newZeroPlacePlusOne}
            onChange={(e) => setNewZeroPlacePlusOne(e.currentTarget.checked)}
          />
          <Button
            color="signal"
            disabled={!newName.trim() || !newDate || !newLocation.trim()}
            loading={createMutation.isPending}
            onClick={() => createMutation.mutate()}
          >
            Создать турнир
          </Button>
          {createMutation.isError && (
            <Text c="red" size="sm">
              {(createMutation.error as Error).message}
            </Text>
          )}
        </Stack>
      </Panel>
    </Stack>
  )
}

function ScheduleTab({
  tournament,
  segments,
  ready,
}: {
  tournament: Tournament
  segments: ScheduleSegment[]
  ready: boolean
}) {
  const closed = useTournamentDayClosed()
  const queryClient = useQueryClient()
  const format = getFormat(tournament)
  const { data: catches = [] } = useCatches(tournament.id)
  const canReseed = catches.length === 0 && !closed

  const reseedMutation = useMutation({
    mutationFn: () => replaceScheduleFromFormat(tournament.id, tournament.event_date, format),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: tournamentKeys.segments(tournament.id) })
      await queryClient.invalidateQueries({ queryKey: tournamentKeys.miniTours(tournament.id) })
      await invalidateTournamentCard(queryClient, tournament.id)
    },
  })

  if (!ready) {
    return <Text c="dimmed">Загрузка расписания…</Text>
  }

  return (
    <Stack gap="md">
      {closed && <ClosedDayNotice />}
      <div>
        <SectionTitle>Как видят зрители</SectionTitle>
        <Timeline segments={segments} delayMinutes={tournament.schedule_delay_minutes} />
      </div>
      <ScheduleOps tournament={tournament} segments={segments} closed={closed} />
      <Panel>
        <Stack gap="sm">
          <SectionTitle>Пересоздать из формата</SectionTitle>
          <Text size="sm" c="dimmed">
            Собирает расписание и мини-туры заново по текущему формату (для Poseidon — 2 тура по 150 мин).
            Доступно только пока нет уловов.
          </Text>
          <Group>
            <Button
              variant="light"
              color="signal"
              disabled={!canReseed}
              loading={reseedMutation.isPending}
              onClick={() => {
                if (
                  !window.confirm(
                    'Пересоздать расписание из формата? Текущие окна дня и мини-туры будут заменены.',
                  )
                ) {
                  return
                }
                reseedMutation.mutate()
              }}
            >
              Пересоздать расписание
            </Button>
          </Group>
          {reseedMutation.isError ? (
            <Text c="red" size="sm">
              {(reseedMutation.error as Error).message}
            </Text>
          ) : null}
        </Stack>
      </Panel>
      {fishingScheduleReady(segments, format) ? (
        <ScheduleEditor
          tournamentId={tournament.id}
          segments={segments}
          format={format}
          disabled={closed}
        />
      ) : (
        <Text size="sm" c="dimmed">
          Это расписание нельзя править как день соревнования: в нём нет полного набора мини-туров.
          Пересоздайте расписание из формата выше.
        </Text>
      )}
    </Stack>
  )
}

function ScheduleOps({
  tournament,
  segments,
  closed,
}: {
  tournament: Tournament
  segments: ScheduleSegment[]
  closed: boolean
}) {
  const now = useNow(5_000)
  const phase = getCurrentPhase(tournament, segments, now)
  const [delay, setDelay] = useState<number | string>(tournament.schedule_delay_minutes)
  const queryClient = useQueryClient()

  useEffect(() => {
    setDelay(tournament.schedule_delay_minutes)
  }, [tournament.id, tournament.schedule_delay_minutes])

  const mutation = useMutation({
    mutationFn: (patch: Parameters<typeof updateScheduleOps>[1]) => updateScheduleOps(tournament.id, patch),
    onSuccess: async () => {
      await invalidateTournamentLists(queryClient)
      await invalidateTournamentCard(queryClient, tournament.id)
    },
  })

  const applyDelay = (minutes: number) => {
    setDelay(minutes)
    mutation.mutate({ schedule_delay_minutes: minutes })
  }

  const pause = () => {
    mutation.mutate({ schedule_paused_at: new Date().toISOString() })
  }

  const resumeWithShift = () => {
    if (!tournament.schedule_paused_at) return
    const pausedMs = Date.now() - new Date(tournament.schedule_paused_at).getTime()
    const extra = Math.max(0, Math.ceil(pausedMs / 60_000))
    const nextDelay = tournament.schedule_delay_minutes + extra
    setDelay(nextDelay)
    mutation.mutate({
      schedule_paused_at: null,
      schedule_delay_minutes: nextDelay,
    })
  }

  return (
    <Panel>
      <Stack gap="md">
        <PhaseClock
          phase={phase}
          delayMinutes={tournament.schedule_delay_minutes}
          paused={Boolean(tournament.schedule_paused_at)}
          archiveLabel={tournament.status === 'finished' ? 'Турнир завершён — расписание архивное' : undefined}
        />
        <SectionTitle>Сдвиг и пауза</SectionTitle>
        <Text size="sm" c="dimmed">
          Если на воде заминка, сдвиньте часы. Запись расписания ниже сбрасывает сдвиг и паузу.
        </Text>
        <Group>
          <Button variant="light" color="signal" disabled={closed} onClick={() => applyDelay(tournament.schedule_delay_minutes + 5)}>
            +5 мин
          </Button>
          <Button variant="light" color="signal" disabled={closed} onClick={() => applyDelay(tournament.schedule_delay_minutes + 10)}>
            +10 мин
          </Button>
          <Button
            variant="light"
            color="signal"
            disabled={closed}
            onClick={() => applyDelay(Math.max(0, tournament.schedule_delay_minutes - 5))}
          >
            −5 мин
          </Button>
          <Button variant="subtle" color="gray" disabled={closed} onClick={() => applyDelay(0)}>
            Сброс
          </Button>
        </Group>
        <NumberInput label="Сдвиг, минуты" min={0} value={delay} onChange={setDelay} disabled={closed} />
        <Button color="signal" disabled={closed} loading={mutation.isPending} onClick={() => applyDelay(Number(delay) || 0)}>
          Применить сдвиг
        </Button>
        <Group>
          {!tournament.schedule_paused_at ? (
            <Button color="yellow" variant="light" disabled={closed} onClick={pause}>
              Пауза
            </Button>
          ) : (
            <Button color="signal" disabled={closed} onClick={resumeWithShift}>
              Снять паузу и учесть сдвиг
            </Button>
          )}
        </Group>
        <Select
          label="Override этапа"
          clearable
          disabled={closed}
          description="Оставьте пустым: этап идёт по часам"
          data={segments.map((segment) => ({ value: segment.key, label: segment.title }))}
          value={tournament.live_phase_override}
          onChange={(value) => mutation.mutate({ live_phase_override: value })}
        />
        {mutation.isError && (
          <Text c="red" size="sm">
            {(mutation.error as Error).message}
          </Text>
        )}
      </Stack>
    </Panel>
  )
}
