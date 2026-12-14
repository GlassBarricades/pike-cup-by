import { useEffect, useRef, useState } from 'react'
import { Button, Checkbox, Group, Select, Stack, Text, TextInput } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../features/auth/AuthProvider'
import { canManageRoles } from '../../features/auth/permissions'
import {
  createTournament,
  restartTournament,
  seedScheduleFromFormat,
  updateTournamentMeta,
} from '../../features/tournament/api'
import {
  invalidateTournamentCard,
  invalidateTournamentLists,
  tournamentKeys,
  useLeagues,
  useMiniTours,
  useSegments,
} from '../../features/tournament/hooks'
import type {
  ScheduleSegment,
  Tournament,
  TournamentMapMode,
  TournamentStatus,
} from '../../features/tournament/types'
import { useStaffTournament } from '../../features/tournament/StaffTournamentContext'
import { useTournamentDayClosed } from '../../features/tournament/useTournamentDayClosed'
import { ClosedDayNotice, PageHero, Panel, TabsBar } from '../../ui'
import { DrawSlipsPanel } from './DrawSlipsPanel'
import { FormatEditPanel } from './FormatEditPanel'
import { FormatSettingsFields, type FormatField } from './FormatSettingsFields'
import { JudgesScreen } from './JudgesScreen'
import { RulesEditScreen } from './RulesEditScreen'
import { ScheduleEditor } from './ScheduleEditor'
import { VenueMapEditor } from './VenueMapEditor'
import { useFormatPresets } from '../../features/formatPresets'
import {
  BOOR_INDIVIDUAL_TEAM_FORMAT,
  cloneFormat,
  FORMAT_PRESETS,
  getFormat,
  legacyDrawMode,
  usesZones,
  tournamentFormatSchema,
  safeParseFormat,
  type TournamentFormat,
} from '../../features/tournament/formats'
import { fishingScheduleReady } from '../../features/tournament/scheduleEdit'

const statusOptions = [
  { value: 'draft', label: 'Черновик' },
  { value: 'published', label: 'Опубликован' },
  { value: 'live', label: 'Идёт' },
  { value: 'finished', label: 'Завершён (архив)' },
]

const FESTIVAL_VALUE = '__festival__'
const CUSTOM_FORMAT = '__custom__'
const EMPTY_OPTIONS: never[] = []

export function TournamentScreen() {
  const { role } = useAuth()
  const isAdmin = canManageRoles(role)
  const { selected, setSelectedId, loading } = useStaffTournament()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const creating = searchParams.get('create') === '1' || (!loading && !selected)
  const { data: segments = [], isSuccess: segmentsReady } = useSegments(creating ? undefined : selected?.id)
  const minis = useMiniTours(creating ? undefined : selected?.id)
  const selectedFormat = selected ? safeParseFormat(selected.format) : null
  const publishReady = segmentsReady && minis.isSuccess && selectedFormat?.success === true &&
    fishingScheduleReady(segments, selectedFormat.data) &&
    selectedFormat.data.structure.tours.every((tour) =>
      Array.from({ length: tour.minis }, (_, index) => index + 1).every((number) =>
        minis.data.some((mini) => mini.tour_number === tour.number && mini.mini_number === number)))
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
    mutationFn: () => {
      if (selected?.status === 'draft' && (status === 'published' || status === 'live') &&
          (!publishReady || !name.trim() || !eventDate || !location.trim())) {
        throw new Error('Для публикации заполните основные данные, формат и расписание.')
      }
      return updateTournamentMeta(selected!.id, {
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
      })
    },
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
        canCancel
        onCancel={() => navigate('/staff')}
        onCreated={(id) => {
          setSelectedId(id)
          navigate(`/staff/tournament?tab=card&tournament=${id}`, { replace: true })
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
  canCancel,
  onCancel,
  onCreated,
}: {
  canCancel: boolean
  onCancel: () => void
  onCreated: (id: string) => void
}) {
  const queryClient = useQueryClient()
  const [params] = useSearchParams()
  const { data: leagues = EMPTY_OPTIONS } = useLeagues()
  const { data: dbPresets = EMPTY_OPTIONS, isPending: presetsLoading } = useFormatPresets()
  const [name, setName] = useState('')
  const [date, setDate] = useState('')
  const [location, setLocation] = useState('')
  const [leagueId, setLeagueId] = useState<string | null>(params.get('league'))
  const [choice, setChoice] = useState<string | null>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const [submitted, setSubmitted] = useState(false)
  const [emptyFormatFields, setEmptyFormatFields] = useState<ReadonlySet<FormatField>>(new Set())
  const [custom, setCustom] = useState<TournamentFormat>(() => {
    const base = cloneFormat(BOOR_INDIVIDUAL_TEAM_FORMAT)
    return {
      ...base,
      structure: { tours: [{ number: 1, minis: 1, day: 1 }], zones: [], zoneRotation: 'fixed' },
      participants: {
        ...base.participants,
        mode: 'teams', catchUnit: 'entry',
        roster: { ...base.participants.roster, captain: false, representative: false },
        juniors: { mark: false, separateStandings: false },
      },
      scoring: {
        algorithm: 'universal', group: 'tour', teamScore: 'own_places',
        zeroPlace: 'group_size', tieAverage: false, tiebreakers: [{ kind: 'total_weight' }],
      },
      standings: { team: true, individual: false, juniors: false },
      draw: { level: 'entry', method: 'none', zonesOnly: false, slipPackId: null },
      setup: { ...base.setup, spectatorRulesHint: false },
    }
  })
  const presets = [
    ...dbPresets.map((row) => ({ value: row.id, label: row.name, format: row.format, presetId: row.id, slug: row.slug })),
    ...FORMAT_PRESETS.filter((row) => !dbPresets.some((preset) => preset.slug === row.id))
      .map((row) => ({ value: row.id, label: row.label, format: row.format, presetId: null, slug: row.id })),
  ]
  const league = leagues.find((row) => row.id === leagueId)
  const suggested = presets.find((row) => row.presetId && row.presetId === league?.default_preset_id)
    ?? (league?.slug === 'pikecup' ? presets.find((row) => row.slug === 'pikecup') : undefined)
  const preset = presets.find((row) => row.value === choice)
  const format = choice === CUSTOM_FORMAT ? custom : preset?.format
  const validation = format ? tournamentFormatSchema.safeParse(format) : null
  const nameError = !name.trim() ? 'Введите название' : undefined
  const dateError = !date ? 'Укажите дату' : undefined
  const locationError = !location.trim() ? 'Укажите место проведения' : undefined
  const choiceError = !choice ? 'Выберите формат турнира'
    : choice !== CUSTOM_FORMAT && !validation?.success ? 'Выберите другой формат. В этом пресете есть ошибки.' : undefined
  const formatErrors: Record<string, string> = {}
  let generalFormatError: string | undefined
  if (choice === CUSTOM_FORMAT && !validation?.success) {
    for (const issue of validation?.error.issues ?? []) {
      const field = issue.path.join('.')
      if (field === 'participants.roster.minAthletes' && issue.code === 'custom') {
        formatErrors[field] = 'Минимум не может быть больше максимума'
      } else {
        formatErrors[field] = issue.message
        generalFormatError ??= 'Проверьте настройки своего формата'
      }
    }
  }
  for (const field of emptyFormatFields) {
    formatErrors[field] = 'Заполните это поле'
  }
  const hasFormatErrors = choice === CUSTOM_FORMAT && Object.keys(formatErrors).length > 0
  const hasErrors = Boolean(nameError || dateError || locationError || choiceError || hasFormatErrors)

  function setFormatFieldFilled(field: FormatField, filled: boolean) {
    setEmptyFormatFields((previous) => {
      const next = new Set(previous)
      if (filled) next.delete(field)
      else next.add(field)
      return next
    })
  }

  function updateCustom(next: TournamentFormat) {
    if (next.structure.tours.length !== custom.structure.tours.length || usesZones(next) !== usesZones(custom)) {
      setEmptyFormatFields((previous) => new Set([...previous].filter((field) => {
        if (field.startsWith('minis:')) return next.structure.tours.some((tour) => field === `minis:${tour.number}`)
        return usesZones(next) || field !== 'rankingGroup'
      })))
    }
    setCustom(next)
  }

  const create = useMutation({
    mutationFn: async () => {
      if (!format || !validation?.success || !name.trim() || !date || !location.trim()) {
        throw new Error('Заполните основные данные и выберите формат.')
      }
      return createTournament({
        name, eventDate: date, location, leagueId: league?.id ?? null,
        status: 'draft', format, formatPresetId: preset?.presetId ?? null,
        withDefaultSchedule: false,
      })
    },
    onSuccess: async (created) => {
      await invalidateTournamentLists(queryClient)
      onCreated(created.id)
    },
  })

  return (
    <Stack gap="lg">
      <PageHero title="Новый турнир" actions={canCancel && (
        <Button variant="subtle" color="gray" size="sm" onClick={onCancel}>Все турниры</Button>
      )} mb={0} />
      <Panel>
        <form ref={formRef} noValidate onSubmit={(event) => {
          event.preventDefault()
          if (create.isPending) return
          setSubmitted(true)
          if (hasErrors || !validation?.success) {
            create.reset()
            requestAnimationFrame(() => {
              const firstError = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]:not(:disabled)')
              firstError?.focus({ preventScroll: true })
              firstError?.scrollIntoView({ block: 'center' })
            })
            return
          }
          create.mutate()
        }}>
          <Stack gap="md">
            <TextInput label="Название" error={submitted && nameError} value={name} onChange={(e) => setName(e.currentTarget.value)} />
            <TextInput label="Дата" error={submitted && dateError} type="date" value={date} onClick={(e) => e.currentTarget.showPicker?.()}
              onChange={(e) => setDate(e.currentTarget.value)} />
            <TextInput label="Место проведения" error={submitted && locationError} value={location} onChange={(e) => setLocation(e.currentTarget.value)} />
            <Select label="Лига (необязательно)" placeholder="Вне лиги" clearable value={leagueId}
              onChange={setLeagueId} data={leagues.map((row) => ({ value: row.id, label: row.name }))} />
            <Select label="Формат турнира" error={submitted && choiceError} value={choice} onChange={setChoice} disabled={presetsLoading}
              placeholder="Выберите формат" allowDeselect={false}
              data={[{ value: CUSTOM_FORMAT, label: 'Свой формат' }, ...presets.map(({ value, label }) => ({ value, label }))]} />
            {!choice && suggested && (
              <Button variant="default" onClick={() => setChoice(suggested.value)}>Выбрать «{suggested.label}»</Button>
            )}
            {choice === CUSTOM_FORMAT && (
              <FormatSettingsFields value={custom} onChange={updateCustom} emptyFields={emptyFormatFields}
                onFieldFilled={setFormatFieldFilled} errors={submitted ? formatErrors : undefined} forCreation />
            )}
            {format && (
              <Text size="sm" c="dimmed">
                {[format.standings.team && 'Командный зачёт', format.standings.individual && 'Личный зачёт'].filter(Boolean).join(' и ')}.
                {' '}Мини-туров по турам: {format.structure.tours.map((tour) => tour.minis).join(' / ')}.
                {' '}Места определяются по весу {format.scoring.group === 'zone_tour' ? 'в каждой зоне' : 'по всему туру'}.
                {' '}В итогах выигрывает меньшая сумма мест.
                {format.scoring.teamScore === 'sum_athlete_places' && ' Командный счёт складывается из мест спортсменов.'}
              </Text>
            )}
            {create.isError && <Text c="red" size="sm">{create.error.message}</Text>}
            <Group>
              <Button type="submit" color="signal" loading={create.isPending}>Сохранить черновик</Button>
            </Group>
            {submitted && hasErrors && (
              <Text c="red" size="sm" role="status">{generalFormatError ?? 'Исправьте отмеченные поля, чтобы сохранить черновик'}</Text>
            )}
          </Stack>
        </form>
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
  const closed = useTournamentDayClosed() && tournament.status !== 'draft'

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
      {fishingScheduleReady(segments, format) ? (
        <ScheduleEditor tournamentId={tournament.id} segments={segments} format={format} disabled={closed} />
      ) : !segments.length && !closed ? (
        <Stack gap="xs" align="start">
          <Text size="sm" c="dimmed">Добавим туры и мини-туры из формата. Время можно изменить после создания.</Text>
          <Button color="signal" loading={createSchedule.isPending} onClick={() => createSchedule.mutate()}>
            Создать расписание
          </Button>
          {createSchedule.isError && <Text c="red" size="sm">{createSchedule.error.message}</Text>}
        </Stack>
      ) : (
        <Text size="sm" c="dimmed">
          В расписании не хватает мини-туров из формата турнира.
        </Text>
      )}
    </Stack>
  )
}
