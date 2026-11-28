import { useEffect, useState } from 'react'
import { Button, Checkbox, Group, NumberInput, Select, Stack, Text, TextInput } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../features/auth/AuthProvider'
import { canManageRoles } from '../../features/auth/permissions'
import {
  createTournament,
  fetchTournamentRulesContent,
  restartTournament,
  seedScheduleFromFormat,
  updateScheduleOps,
  updateTournamentMeta,
} from '../../features/tournament/api'
import { formatTournamentDate } from '../../features/tournament/date'
import {
  invalidateTournamentCard,
  invalidateTournamentLists,
  tournamentKeys,
  useLeagues,
  useSegments,
} from '../../features/tournament/hooks'
import { getCurrentPhase } from '../../features/tournament/schedule'
import type {
  ScheduleSegment,
  Tournament,
  TournamentMapMode,
  TournamentStatus,
} from '../../features/tournament/types'
import { useStaffTournament } from '../../features/tournament/StaffTournamentContext'
import { useTournamentDayClosed } from '../../features/tournament/useTournamentDayClosed'
import { useNow } from '../../features/tournament/useNow'
import { ClosedDayNotice, PageHero, Panel, PhaseClock, SectionTitle, TabsBar, Timeline } from '../../ui'
import { DrawSlipsPanel } from './DrawSlipsPanel'
import { FormatEditPanel } from './FormatEditPanel'
import { FormatSettingsFields, hasRequiredFormatFields, type FormatField } from './FormatSettingsFields'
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
  getFormat,
  legacyDrawMode,
  usesUniversalScoring,
  usesZones,
  tournamentFormatSchema,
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
const CUSTOM_FORMAT = '__custom__'
const EMPTY_OPTIONS: never[] = []

export function TournamentScreen() {
  const { role } = useAuth()
  const isAdmin = canManageRoles(role)
  const { selected, setSelectedId, tournaments, loading } = useStaffTournament()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const creating = searchParams.get('create') === '1' || (!loading && !selected)
  const { data: segments = [], isSuccess: segmentsReady } = useSegments(creating ? undefined : selected?.id)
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

  const hasMetaChanges = selected && (
    name !== selected.name ||
    location !== selected.location ||
    eventDate !== selected.event_date ||
    status !== selected.status ||
    organizers !== selected.organizers.join(', ') ||
    zeroPlacePlusOne !== (selected.zero_place_is_group_size_plus_one !== false) ||
    mapMode !== (selected.map_mode === 'geo' ? 'geo' : 'schematic') ||
    drawZonesOnly !== Boolean(selected.draw_zones_only) ||
    leagueId !== (selected.league_id ?? FESTIVAL_VALUE)
  )

  const saveMutation = useMutation({
    mutationFn: () =>
      updateTournamentMeta(selected!.id, {
        name,
        location,
        event_date: eventDate,
        ...(status !== selected!.status ? { status } : {}),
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
        canCancel
        onCancel={() => navigate('/staff')}
        onCreated={(id) => {
          setSelectedId(id)
          navigate(`/staff/overview?tournament=${id}`, { replace: true })
        }}
      />
    )
  }

  if (!selected) {
    return null
  }

  if (searchParams.get('tab') === 'slips') {
    return usesZones(getFormat(selected)) ? <DrawSlipsPanel tournament={selected} /> : <Text>Жеребьёвка отключена.</Text>
  }

  return (
    <Stack gap="lg">
      <TabsBar
        tabs={[
          { value: 'card', label: 'Основное' },
          { value: 'format', label: 'Формат' },
          { value: 'venue', label: 'Площадка' },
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
          ) : active === 'rules' ? (
            <RulesEditScreen embedded />
          ) : active === 'judges' ? (
            <JudgesScreen embedded />
          ) : active === 'schedule' ? (
            <ScheduleTab tournament={selected} segments={segments} ready={segmentsReady} />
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
              {(hasMetaChanges || saveMutation.isPending || saveMutation.isError) && (
                <Panel style={{ position: 'sticky', bottom: 'env(safe-area-inset-bottom, 0px)', zIndex: 2 }}>
                  <Group justify="space-between">
                    {saveMutation.isError && <Text c="red" size="sm">{saveMutation.error.message}</Text>}
                    <Button color="signal" ml="auto" loading={saveMutation.isPending} onClick={() => saveMutation.mutate()}>
                      Сохранить основное
                    </Button>
                  </Group>
                </Panel>
              )}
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
  const { data: leagues = EMPTY_OPTIONS } = useLeagues()
  const { data: dbPresets = EMPTY_OPTIONS, isPending: presetsLoading } = useFormatPresets()
  const [step, setStep] = useState<'details' | 'format' | 'review'>('details')
  const [newName, setNewName] = useState('')
  const [newLocation, setNewLocation] = useState('')
  const [newDate, setNewDate] = useState('')
  const [newStatus, setNewStatus] = useState<TournamentStatus>('draft')
  const [newOrganizers, setNewOrganizers] = useState('')
  const [withSchedule, setWithSchedule] = useState(true)
  const [copyRules, setCopyRules] = useState(false)
  const [newLeagueId, setNewLeagueId] = useState<string | null>(null)
  const [format, setFormat] = useState<TournamentFormat>(BOOR_INDIVIDUAL_TEAM_FORMAT)
  const [formatPresetId, setFormatPresetId] = useState<string | null>(null)
  const [formatChoice, setFormatChoice] = useState<string | null>(null)
  const [filledFormatFields, setFilledFormatFields] = useState<ReadonlySet<FormatField>>(() => new Set())

  const markFormatField = (field: FormatField, filled: boolean) => {
    setFilledFormatFields((previous) => {
      if (previous.has(field) === filled) return previous
      const next = new Set(previous)
      if (filled) next.add(field)
      else next.delete(field)
      return next
    })
  }

  const formatOptions = [
    { value: CUSTOM_FORMAT, label: 'Свой формат' },
    ...dbPresets.map((preset) => ({ value: preset.id, label: preset.name })),
    ...FORMAT_PRESETS
      .filter((preset) => !dbPresets.some((row) => row.slug === preset.id))
      .map((preset) => ({ value: preset.id, label: preset.label })),
  ]

  useEffect(() => {
    if (formatChoice !== null) return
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
  }, [newLeagueId, leagues, dbPresets, formatChoice])

  const leagueSelectData = [
    { value: FESTIVAL_VALUE, label: 'Фестиваль (без лиги)' },
    ...leagues.map((league) => ({ value: league.id, label: league.name })),
  ]

  const applyFormatPreset = (id: string) => {
    setFormatChoice(id)
    if (id === CUSTOM_FORMAT) {
      const custom = cloneFormat(BOOR_INDIVIDUAL_TEAM_FORMAT)
      setFilledFormatFields(new Set())
      setFormat({
        ...custom,
        structure: { ...custom.structure, zones: [], zoneRotation: 'fixed' },
        participants: {
          ...custom.participants,
          roster: { ...custom.participants.roster, captain: false, representative: false },
          juniors: { mark: false, separateStandings: false },
        },
        scoring: { ...custom.scoring, algorithm: 'universal', group: 'tour', tieAverage: false },
        standings: { team: false, individual: false, juniors: false },
        draw: { ...custom.draw, method: 'none', zonesOnly: false, slipPackId: null },
        setup: {
          ...custom.setup,
          scheduleTemplate: { ...custom.setup.scheduleTemplate, dayStartTime: undefined },
          spectatorRulesHint: false,
        },
      })
      setFormatPresetId(null)
      return
    }
    const db = dbPresets.find((p) => p.id === id)
    if (db) {
      setFormat(cloneFormat(db.format))
      setFormatPresetId(db.id)
      return
    }
    const code = FORMAT_PRESETS.find((p) => p.id === id)
    if (code) {
      setFormat(cloneFormat(code.format))
      setFormatPresetId(null)
    }
  }

  const customFormat = formatChoice === CUSTOM_FORMAT
  const customFieldsReady = customFormat && hasRequiredFormatFields(format, filledFormatFields)
  const customValidation = customFieldsReady ? tournamentFormatSchema.safeParse(format) : null
  const standingsReady = format.standings.team || (format.participants.catchUnit === 'athlete' && format.standings.individual)
  const customReady = customValidation?.success === true && standingsReady

  const createMutation = useMutation({
    mutationFn: async (saveEarlyDraft: boolean) => {
      if (customFormat && !customReady) throw new Error('Заполните настройки своего формата.')
      let rulesSource: string | undefined
      if (!saveEarlyDraft && copyRules && tournaments.length > 0) {
        for (const tournament of tournaments) {
          const text = await fetchTournamentRulesContent(tournament.id)
          if (text.trim().length > 40) {
            rulesSource = text
            break
          }
        }
      }
      return createTournament({
        name: newName,
        eventDate: newDate,
        location: newLocation,
        status: saveEarlyDraft ? 'draft' : newStatus,
        leagueId: !newLeagueId || newLeagueId === FESTIVAL_VALUE ? null : newLeagueId,
        format,
        formatPresetId,
        organizers: newOrganizers
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        rulesContent: rulesSource,
        withDefaultSchedule: !saveEarlyDraft && withSchedule,
      })
    },
    onSuccess: async (created) => {
      await invalidateTournamentLists(queryClient)
      onCreated(created.id)
    },
  })

  const detailsReady = Boolean(newName.trim() && newDate && newLocation.trim())
  const needsSchedule = (newStatus === 'published' || newStatus === 'live') && !withSchedule
  const formatLabel = formatOptions.find((option) => option.value === formatChoice)?.label

  return (
    <Stack gap="lg">
      <PageHero
        title="Новый турнир"
        actions={canCancel && (
          <Button variant="subtle" color="gray" size="sm" onClick={onCancel}>
            Все турниры
          </Button>
        )}
        mb={0}
      />

      <Panel>
        <Stack gap="md">
          {step === 'details' && (
            <>
              <SectionTitle>1. Основное</SectionTitle>
              <TextInput label="Название" value={newName} onChange={(e) => setNewName(e.currentTarget.value)} />
              <TextInput
                label="Дата"
                type="date"
                value={newDate}
                onClick={(e) => e.currentTarget.showPicker?.()}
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
                placeholder="Выберите лигу или фестиваль"
                value={newLeagueId}
                onChange={setNewLeagueId}
                searchable
              />
              <Group>
                <Button color="signal" disabled={!detailsReady || createMutation.isPending} onClick={() => setStep('format')}>
                  Далее
                </Button>
                <Button variant="default" disabled={!detailsReady || (customFormat && !customReady)} loading={createMutation.isPending} onClick={() => createMutation.mutate(true)}>
                  Сохранить черновик
                </Button>
              </Group>
            </>
          )}
          {step === 'format' && (
            <>
              <SectionTitle>2. Формат</SectionTitle>
              <Select
                label="Формат турнира"
                data={formatOptions}
                value={formatChoice}
                placeholder={presetsLoading ? 'Загрузка пресетов…' : 'Выберите формат'}
                disabled={presetsLoading}
                onChange={(v) => v && applyFormatPreset(v)}
                allowDeselect={false}
              />
              {customFormat && (
                <>
                  <FormatSettingsFields
                    value={format}
                    onChange={setFormat}
                    filledFields={filledFormatFields}
                    onFieldFilled={markFormatField}
                  />
                  {!customFieldsReady ? (
                    <Text size="sm" c="dimmed">Заполните поля формата, чтобы перейти дальше.</Text>
                  ) : customValidation && !customValidation.success ? (
                    <Text size="sm" c="red">{customValidation.error.issues[0]?.message}</Text>
                  ) : !standingsReady ? (
                    <Text size="sm" c="dimmed">Выберите зачёт, соответствующий способу записи улова.</Text>
                  ) : null}
                </>
              )}
              <Group>
                <Button variant="default" onClick={() => setStep('details')}>Назад</Button>
                <Button color="signal" disabled={!formatChoice || (customFormat && !customReady)} onClick={() => setStep('review')}>Далее</Button>
              </Group>
            </>
          )}
          {step === 'review' && (
            <>
              <SectionTitle>3. Проверка и публикация</SectionTitle>
              <Stack gap={4}>
                <Text fw={700}>{newName}</Text>
                <Text size="sm">{formatTournamentDate(newDate)} · {newLocation}</Text>
                <Text size="sm" c="dimmed">{formatLabel}</Text>
              </Stack>
              <TextInput
                label="Оргкомитет (через запятую)"
                value={newOrganizers}
                onChange={(e) => setNewOrganizers(e.currentTarget.value)}
              />
              <Select
                label="Статус"
                data={createStatusOptions}
                value={newStatus}
                onChange={(v) => setNewStatus((v as TournamentStatus) ?? 'draft')}
              />
              <Checkbox
                label="Создать типовое расписание и мини-туры"
                checked={withSchedule}
                onChange={(e) => setWithSchedule(e.currentTarget.checked)}
              />
              <Checkbox
                label="Скопировать регламент с существующего турнира"
                checked={copyRules}
                onChange={(e) => setCopyRules(e.currentTarget.checked)}
                disabled={tournaments.length === 0}
              />
              {needsSchedule && <Text size="sm" c="dimmed">Для публикации включите расписание или сохраните черновик.</Text>}
              <Group>
                <Button variant="default" disabled={createMutation.isPending} onClick={() => setStep('format')}>Назад</Button>
                <Button color="signal" disabled={needsSchedule} loading={createMutation.isPending} onClick={() => createMutation.mutate(false)}>
                  {newStatus === 'draft' ? 'Сохранить черновик' : newStatus === 'published' ? 'Опубликовать' : 'Создать турнир'}
                </Button>
              </Group>
            </>
          )}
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

  const format = getFormat(tournament)
  const queryClient = useQueryClient()
  const createSchedule = useMutation({
    mutationFn: () => seedScheduleFromFormat(tournament.id, tournament.event_date, format),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: tournamentKeys.segments(tournament.id) })
      await queryClient.invalidateQueries({ queryKey: tournamentKeys.miniTours(tournament.id) })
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
      {fishingScheduleReady(segments, format) ? (
        <ScheduleEditor tournamentId={tournament.id} segments={segments} format={format} disabled={closed} />
      ) : !segments.length && !closed && usesUniversalScoring(format) ? (
        <Stack gap="xs" align="start">
          <Button color="signal" loading={createSchedule.isPending} onClick={() => createSchedule.mutate()}>
            Создать расписание из формата
          </Button>
          {createSchedule.isError && <Text c="red" size="sm">{createSchedule.error.message}</Text>}
        </Stack>
      ) : (
        <Text size="sm" c="dimmed">
          Это расписание нельзя править как день соревнования: в нём нет полного набора мини-туров.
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
