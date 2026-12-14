import { TourProtocolEditor } from '../staff/TourProtocolEditor'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Badge, Button, Group, SegmentedControl, Select, Stack, Text, TextInput, UnstyledButton } from '@mantine/core'
import { IconSearch } from '@tabler/icons-react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../../features/auth/AuthProvider'
import { canManageTournament } from '../../features/auth/permissions'
import { addCatch, deleteCatch, isZoneWeighingCompleted, setZoneWeighingCompleted } from '../../features/tournament/api'
import { getFormat, isAthleteCatch, speciesEnabled, usesZones } from '../../features/tournament/formats'
import { formatTournamentDate, statusLabel } from '../../features/tournament/date'
import {
    tournamentKeys,
    useCatchAuthors,
    useCatches,
    useEntries,
    useMiniTours,
    useMyZoneAssignments,
    useRefreshTournament,
    useSegments,
    useTournament,
    useTournaments,
    useZoneJudges,
} from '../../features/tournament/hooks'
import { IndividualConsole } from './IndividualConsole'
import { WeightNumpad } from './WeightNumpad'
import { useTournamentDayClosed } from '../../features/tournament/useTournamentDayClosed'
import {
    getCurrentPhase,
    isFishingComplete,
    physicalZone,
    previousFishingSlot,
    resolveMapWindow,
    resolveWeighTarget,
    slotTitle,
    tourNumberFromPhase,
} from '../../features/tournament/schedule'
import { useNow } from '../../features/tournament/useNow'
import {
    entryTeamName,
    type CatchRow,
    type MiniTour,
    type Tournament,
    type ZoneCode,
    type ZoneJudgeAssignment,
} from '../../features/tournament/types'
import { EmptyState, Panel, VenueMapView } from '../../ui'

type Panel = 'console' | 'results'

const CONSOLE_TOURNAMENT_KEY = 'pikecup.judgeConsoleTournamentId'

function readConsoleTournamentId(): string | null {
    try {
        return sessionStorage.getItem(CONSOLE_TOURNAMENT_KEY)
    } catch {
        return null
    }
}

function writeConsoleTournamentId(id: string | null) {
    try {
        if (id) sessionStorage.setItem(CONSOLE_TOURNAMENT_KEY, id)
        else sessionStorage.removeItem(CONSOLE_TOURNAMENT_KEY)
    } catch {
        /* ignore */
    }
}

function tourWeight(entryId: string, tourNumber: number, catches: CatchRow[], miniTours: MiniTour[]): number {
    const miniIds = new Set(miniTours.filter((m) => m.tour_number === tourNumber).map((m) => m.id))
    return catches.filter((c) => c.entry_id === entryId && miniIds.has(c.mini_tour_id)).reduce((sum, c) => sum + c.weight_grams, 0)
}

function tourCatches(entryId: string, tourNumber: number, catches: CatchRow[], miniTours: MiniTour[]): CatchRow[] {
    const miniIds = new Set(miniTours.filter((m) => m.tour_number === tourNumber).map((m) => m.id))
    return catches.filter((c) => c.entry_id === entryId && miniIds.has(c.mini_tour_id)).sort((a, b) => a.created_at.localeCompare(b.created_at))
}

function formatLogTime(iso: string): string {
    return new Date(iso).toLocaleString('ru-RU', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
    })
}

export function ConsoleScreen() {
    const { user, role, loading: authLoading } = useAuth()
    const isOrg = canManageTournament(role)
    const {
        data: assignments = [],
        isPending: assignmentsPending,
    } = useMyZoneAssignments(user?.id)
    const { data: allTournaments = [], isPending: tournamentsPending } = useTournaments(
        undefined,
        Boolean(isOrg),
    )
    const [searchParams] = useSearchParams()
    const [pickedId, setPickedId] = useState<string | null>(
        () => searchParams.get('tournament') ?? readConsoleTournamentId(),
    )

    const orgOptions = useMemo(
        () => allTournaments.filter((t) => t.status === 'live' || t.status === 'published'),
        [allTournaments],
    )

    const pickTournament = useCallback((id: string) => {
        setPickedId(id)
        writeConsoleTournamentId(id)
    }, [])

    const assignmentByTournament = useMemo(() => {
        const map = new Map<string, ZoneJudgeAssignment>()
        for (const row of assignments) map.set(row.tournament_id, row)
        return map
    }, [assignments])

    const selectable = useMemo(() => {
        if (!isOrg) {
            return assignments.map((a) => ({
                id: a.tournament_id,
                label: `${formatTournamentDate(a.tournament.event_date)} · ${a.tournament.name}${a.zone ? ` · зона ${a.zone}` : ''}`,
                tournament: a.tournament,
                zone: a.zone as ZoneCode | null,
            }))
        }
        return orgOptions.map((t) => ({
            id: t.id,
            label: `${formatTournamentDate(t.event_date)} · ${t.name} (${statusLabel[t.status]})`,
            tournament: t,
            zone: null as ZoneCode | null,
        }))
    }, [assignments, orgOptions, isOrg])

    const activeId =
        (pickedId && selectable.some((s) => s.id === pickedId) ? pickedId : null) ??
        selectable[0]?.id ??
        null
    const active = selectable.find((s) => s.id === activeId) ?? null

    useEffect(() => {
        if (active && pickedId !== active.id) {
            writeConsoleTournamentId(active.id)
        }
    }, [active, pickedId])

    const loading =
        authLoading || !user || (isOrg ? tournamentsPending : assignmentsPending)

    if (loading) {
        return (
            <Text size="sm" c="dimmed" p="md">
                Загрузка пульта…
            </Text>
        )
    }

    if (!isOrg && assignments.length === 0) {
        return (
            <EmptyState
                title="Пульт судьи"
                description="Вас ещё не назначили судить текущий турнир. Попросите организатора добавить вас в разделе «Судьи»."
            />
        )
    }

    if (isOrg && orgOptions.length === 0) {
        return (
            <EmptyState
                title="Пульт судьи"
                description="Нет опубликованных или идущих турниров."
            />
        )
    }

    if (!active) {
        return (
            <EmptyState title="Пульт судьи" description="Нет доступных турниров для пульта." />
        )
    }

    const assignedZone =
        assignmentByTournament.get(active.id)?.zone ?? active.zone

    return (
        <Stack gap="sm">
            {selectable.length > 1 && (
                <Select
                    label="Турнир"
                    data={selectable.map((s) => ({ value: s.id, label: s.label }))}
                    value={active.id}
                    onChange={(v) => {
                        if (v) pickTournament(v)
                    }}
                    searchable
                    size="sm"
                />
            )}
            {isAthleteCatch(getFormat(active.tournament)) ? (
                <IndividualConsole key={active.id} tournament={active.tournament} assignedZone={assignedZone} />
            ) : (
                <PikecupConsole key={active.id} tournament={active.tournament} assignedZone={assignedZone} />
            )}
        </Stack>
    )
}

function PikecupConsole({
    tournament,
    assignedZone,
}: {
    tournament: Tournament
    assignedZone: ZoneCode | null
}) {
    const { user, role } = useAuth()
    const isOrg = canManageTournament(role)
    const tournamentId = tournament.id
    const { data: liveTournament } = useTournament(tournamentId)
    const activeTournament = liveTournament ?? tournament
    const closed = useTournamentDayClosed(activeTournament)
    const format = getFormat(activeTournament)
    const zoned = usesZones(format)
    const now = useNow()

    const { data: entries = [] } = useEntries(tournamentId)
    const { data: miniTours = [] } = useMiniTours(tournamentId)
    const { data: catches = [] } = useCatches(tournamentId)
    const { data: segments = [] } = useSegments(tournamentId)
    const { data: zoneJudges = [], isPending: zoneJudgesPending } = useZoneJudges(tournamentId)
    const { data: authors } = useCatchAuthors(catches)
    const { refresh, isFetching: refreshing } = useRefreshTournament(tournamentId)

    const queryClient = useQueryClient()
    const scrollerRef = useRef<HTMLDivElement>(null)

    const myAssignment = useMemo(
        () =>
            zoned && assignedZone
                ? { zone: assignedZone }
                : (zoneJudges.find((j) => j.user_id === user?.id && (j.zone !== null) === zoned) ?? null),
        [assignedZone, zoneJudges, user?.id, zoned],
    )

    const [orgZone, setOrgZone] = useState<ZoneCode>('A')
    const zone: ZoneCode | null = zoned ? myAssignment?.zone ?? (isOrg ? orgZone : null) : null
    const showOrgZonePicker = zoned && isOrg && !myAssignment?.zone

    const phase = getCurrentPhase(activeTournament, segments, now)
    const scheduleTour = tourNumberFromPhase(phase)
    const [manualTour, setManualTour] = useState<number | null>(null)
    const tourNumber: number = manualTour ?? scheduleTour ?? 1

    useEffect(() => {
        if (scheduleTour) setManualTour(null)
    }, [scheduleTour])

    const [panel, setPanel] = useState<Panel>('console')
    const [search, setSearch] = useState('')
    const [editingEntryId, setEditingEntryId] = useState<string | null>(null)
    const [editingMiniTourId, setEditingMiniTourId] = useState<string | null>(null)
    const [addMiniTourId, setAddMiniTourId] = useState<string | null>(null)
    const [addEntryId, setAddEntryId] = useState<string | null>(null)
    const [catchSpecies, setCatchSpecies] = useState<string | null>(null)
    const [failedSave, setFailedSave] = useState<{
        grams: number
        entryId: string
        miniTourId: string
        species?: string | null
    } | null>(null)
    const [savedNote, setSavedNote] = useState(false)
    const [showVenueMap, setShowVenueMap] = useState(false)
    const swipeLocked = Boolean(editingEntryId)

    const speciesOn = speciesEnabled(format)
    const speciesList = format.catch.species.list
    const minFishWeightG = format.catch.minFishWeightG

    useEffect(() => {
        if (!speciesOn) {
            setCatchSpecies(null)
            return
        }
        if (catchSpecies && speciesList.includes(catchSpecies)) return
        setCatchSpecies(speciesList[0] ?? null)
    }, [speciesOn, speciesList, catchSpecies])

    const zoneEntries = useMemo(() => {
        const needle = search.trim().toLocaleLowerCase('ru')
        return entries
            .filter((e) => zoned ? physicalZone(e.start_zone, tourNumber, format) === zone : e.status === 'registered' || e.status === 'confirmed')
            .filter((e) => {
                if (!needle) return true
                return entryTeamName(e).toLocaleLowerCase('ru').includes(needle)
            })
            .sort((a, b) => entryTeamName(a).localeCompare(entryTeamName(b), 'ru'))
    }, [entries, tourNumber, zone, search, format, zoned])

    const weighedCount = useMemo(
        () => zoneEntries.filter((e) => tourWeight(e.id, tourNumber, catches, miniTours) > 0).length,
        [zoneEntries, tourNumber, catches, miniTours]
    )

    const resultGroups = useMemo(() => {
        return zoneEntries
            .map((entry) => {
                const rows = tourCatches(entry.id, tourNumber, catches, miniTours)
                const weight = rows.reduce((sum, c) => sum + c.weight_grams, 0)
                return { entry, rows, weight }
            })
            .filter((r) => r.rows.length > 0)
            .sort((a, b) => entryTeamName(a.entry).localeCompare(entryTeamName(b.entry), 'ru'))
    }, [zoneEntries, tourNumber, catches, miniTours])

    const tourMinis = useMemo(
        () =>
            miniTours
                .filter((m) => m.tour_number === tourNumber)
                .slice()
                .sort((a, b) => a.mini_number - b.mini_number),
        [miniTours, tourNumber],
    )

    const addTeamOptions = useMemo(
        () =>
            entries
                .filter((e) => zoned ? physicalZone(e.start_zone, tourNumber, format) === zone : e.status === 'registered' || e.status === 'confirmed')
                .slice()
                .sort((a, b) => entryTeamName(a).localeCompare(entryTeamName(b), 'ru'))
                .map((e) => ({ value: e.id, label: entryTeamName(e) })),
        [entries, tourNumber, zone, format, zoned],
    )

    const editingEntry = entries.find((e) => e.id === editingEntryId)
    const mapWindow = resolveMapWindow(activeTournament, segments, now)
    const clockKey = mapWindow
        ? `${mapWindow.state}-${mapWindow.state === 'off' ? mapWindow.label : `${mapWindow.tour}-${mapWindow.mini}`}-${phase?.kind ?? ''}-${tourNumber}`
        : 'none'
    const [stepState, setStepState] = useState({ key: '', back: false })
    if (stepState.key !== clockKey) {
        setStepState({ key: clockKey, back: false })
    }
    const baseTarget = mapWindow
        ? resolveWeighTarget({
              window: mapWindow,
              segments,
              phaseKind: phase?.kind ?? null,
              selectedTour: tourNumber,
              stepBack: false,
          })
        : { slot: null, note: null }
    const weighTarget = mapWindow
        ? resolveWeighTarget({
              window: mapWindow,
              segments,
              phaseKind: phase?.kind ?? null,
              selectedTour: tourNumber,
              stepBack: stepState.back,
          })
        : baseTarget
    const canStepBack = baseTarget.slot != null && previousFishingSlot(baseTarget.slot, segments) != null
    const weighMiniId =
        weighTarget.slot == null
            ? null
            : (miniTours.find((mini) => mini.tour_number === weighTarget.slot?.tour && mini.mini_number === weighTarget.slot?.mini)?.id ?? null)
    const activeEditMiniTourId = editingMiniTourId ?? weighMiniId
    const activeEditMini = activeEditMiniTourId
        ? (miniTours.find((m) => m.id === activeEditMiniTourId) ?? null)
        : null
    const weighLabel = weighTarget.slot ? `${slotTitle(weighTarget.slot)}${weighTarget.note ? ` · ${weighTarget.note}` : ''}` : null
    const editTargetLabel = activeEditMini
        ? editingMiniTourId
            ? `Тур ${activeEditMini.tour_number} · МТ ${activeEditMini.mini_number}`
            : weighLabel
        : null
    const editingWeight = editingEntryId && activeEditMiniTourId
        ? catches
              .filter((c) => c.entry_id === editingEntryId && c.mini_tour_id === activeEditMiniTourId)
              .reduce((sum, c) => sum + c.weight_grams, 0)
        : 0
    const msLeft = phase?.endsAtEffective != null ? Math.max(0, phase.endsAtEffective.getTime() - phase.effectiveNow.getTime()) : null
    const minutesLeft = msLeft != null && (phase?.kind === 'active' || phase?.kind === 'gap') ? Math.ceil(msLeft / 60_000) : null

    useEffect(() => {
        if (addMiniTourId && !tourMinis.some((m) => m.id === addMiniTourId)) {
            setAddMiniTourId(null)
            setAddEntryId(null)
        }
    }, [tourMinis, addMiniTourId])

    useEffect(() => {
        if (addMiniTourId) return
        if (weighMiniId && tourMinis.some((m) => m.id === weighMiniId)) {
            setAddMiniTourId(weighMiniId)
        } else if (tourMinis[0]) {
            setAddMiniTourId(tourMinis[0].id)
        }
    }, [weighMiniId, tourMinis, addMiniTourId])

    const invalidate = useCallback(async () => {
        if (tournamentId) {
            await queryClient.invalidateQueries({ queryKey: tournamentKeys.catches(tournamentId) })
        }
    }, [queryClient, tournamentId])

    const fishingDone = isFishingComplete(activeTournament, segments, now)
    const weighingDone = isZoneWeighingCompleted(zoneJudges, zone, !zoned)
    const inputLocked = closed || weighingDone

    const weighDoneMutation = useMutation({
        mutationFn: (completed: boolean) => {
            if (zoned && !zone) throw new Error('Нет зоны')
            return setZoneWeighingCompleted({ tournamentId, zone, completed })
        },
        onSuccess: async () => {
            if (tournamentId) {
                await queryClient.invalidateQueries({ queryKey: tournamentKeys.zoneJudges(tournamentId) })
            }
        },
    })

    const saveMutation = useMutation({
        mutationFn: (input: {
            grams: number
            entryId: string
            miniTourId: string
            species?: string | null
        }) => {
            if (closed) throw new Error('Турнир завершён')
            if (weighingDone) throw new Error('Взвешивание завершено — нажмите «Продолжить взвешивание»')
            if (speciesOn && !input.species) throw new Error('Выберите вид рыбы')
            const belowMin = minFishWeightG != null && input.grams < minFishWeightG
            return addCatch({
                entryId: input.entryId,
                miniTourId: input.miniTourId,
                weightGrams: input.grams,
                userId: user!.id,
                tournamentId: tournamentId,
                species: speciesOn ? input.species ?? null : undefined,
                counted: belowMin ? false : undefined,
            })
        },
        onMutate: async () => {
            if (!tournamentId) return
            await queryClient.cancelQueries({ queryKey: tournamentKeys.catches(tournamentId) })
        },
        onSuccess: (row) => {
            if (tournamentId) {
                queryClient.setQueryData<CatchRow[]>(tournamentKeys.catches(tournamentId), (prev) => {
                    const list = prev ?? []
                    if (list.some((c) => c.id === row.id)) return list
                    return [row, ...list]
                })
            }
            setFailedSave(null)
            setSavedNote(true)
            setEditingEntryId(null)
            setEditingMiniTourId(null)
        },
        onError: (_error, input) => {
            setSavedNote(false)
            setFailedSave(input)
        },
    })

    useEffect(() => {
        if (!savedNote) return
        const timer = window.setTimeout(() => setSavedNote(false), 2500)
        return () => window.clearTimeout(timer)
    }, [savedNote])

    const deleteMutation = useMutation({
        mutationFn: (catchId: string) => deleteCatch(catchId),
        onSuccess: invalidate,
    })

    const goToPanel = (next: Panel) => {
        setPanel(next)
        const el = scrollerRef.current
        if (!el) return
        el.scrollTo({ left: next === 'results' ? el.clientWidth : 0, behavior: 'smooth' })
    }

    const onScroll = () => {
        const el = scrollerRef.current
        if (!el || swipeLocked) return
        const next: Panel = el.scrollLeft > el.clientWidth * 0.45 ? 'results' : 'console'
        setPanel(next)
    }

    useEffect(() => {
        if (swipeLocked) return
        const el = scrollerRef.current
        if (!el) return
        el.scrollTo({ left: panel === 'results' ? el.clientWidth : 0, behavior: 'auto' })
    }, [swipeLocked, panel])

    if (!isOrg && (!assignedZone || !zoned) && zoneJudgesPending) {
        return (
            <Text size="sm" c="dimmed" p="md">
                Загрузка назначения…
            </Text>
        )
    }

    if (!isOrg && !myAssignment) {
        return (
            <EmptyState
                title="Пульт судьи"
                description="Вас ещё не назначили судить этот турнир. Попросите организатора добавить вас в разделе «Судьи»."
            />
        )
    }

    return (
        <div className={`pc-judge-console ${swipeLocked ? 'pc-judge-console--locked' : ''}`}>
            <Stack gap="sm" className="pc-judge-console-header">
        {!isOrg && !weighingDone && (activeTournament.status === 'published' || activeTournament.status === 'live') && (
          <details>
            <summary>Внести итоги тура</summary>
            <TourProtocolEditor tournament={activeTournament} judgeZone={zone} />
          </details>
        )}

                {closed && (
                    <Text size="sm" c="dimmed">
                        Турнир завершён. Взвешивание закрыто до перезапуска.
                    </Text>
                )}
                {activeTournament.map_mode === 'geo' && activeTournament.venue_map && (
                    <Stack gap={6}>
                        <Button
                            size="compact-xs"
                            variant="light"
                            onClick={() => setShowVenueMap((v) => !v)}
                        >
                            {showVenueMap ? 'Скрыть карту площадки' : 'Карта площадки'}
                        </Button>
                        {showVenueMap && (
                            <VenueMapView venueMap={activeTournament.venue_map} height={220} />
                        )}
                    </Stack>
                )}
                {fishingDone && !closed && (zoned || zoneJudges.some((judge) => judge.zone === null)) && (
                    <Group justify="space-between" align="center" wrap="wrap" gap="xs">
                        <Text size="sm" c={weighingDone ? 'teal' : 'dimmed'}>
                            {weighingDone
                                ? 'Взвешивание отмечено как завершённое'
                                : 'Ловля окончена — вес пишется в последний мини-тур'}
                        </Text>
                        <Button
                            size="compact-sm"
                            color={weighingDone ? 'gray' : 'signal'}
                            variant={weighingDone ? 'light' : 'filled'}
                            loading={weighDoneMutation.isPending}
                            disabled={zoned && !zone}
                            onClick={() => {
                                if (!weighingDone) {
                                    if (!window.confirm(`Отметить взвешивание ${zoned ? `зоны ${zone}` : 'турнира'} как завершённое?`)) return
                                }
                                setEditingEntryId(null)
                                weighDoneMutation.mutate(!weighingDone)
                            }}
                        >
                            {weighingDone ? 'Продолжить взвешивание' : 'Закончить взвешивание'}
                        </Button>
                    </Group>
                )}
                {weighDoneMutation.isError && (
                    <Text size="sm" c="red">
                        {(weighDoneMutation.error as Error).message}
                    </Text>
                )}
                {failedSave && !editingEntryId && (
                    <Group justify="space-between" align="center" wrap="nowrap" gap="xs">
                        <Text size="sm" c="red">
                            Не записано {failedSave.grams.toLocaleString('ru-RU')} г
                        </Text>
                        <Button
                            size="compact-xs"
                            color="signal"
                            loading={saveMutation.isPending}
                            onClick={() => saveMutation.mutate(failedSave)}
                        >
                            Повторить
                        </Button>
                    </Group>
                )}
                {savedNote && !failedSave && (
                    <Text size="sm" c="dimmed">
                        Записано
                    </Text>
                )}
                <Group justify="space-between" align="center" wrap="wrap" gap="xs">
                    <Group gap="xs">
                        <Badge color={zone === 'A' ? 'zoneA' : zone === 'B' ? 'zoneB' : 'signal'} size="lg" variant="filled">
                            {zoned ? `Зона ${zone}` : 'Весь турнир'}
                        </Badge>
                        <Badge variant="outline" color="gray" className="pc-tabular">
                            {weighedCount}/{zoneEntries.length}
                        </Badge>
                    </Group>
                    <Group gap="xs">
                        <Button size="compact-xs" variant="light" color="signal" loading={refreshing} onClick={() => void refresh()}>
                            Обновить
                        </Button>
                        <Select
                            aria-label="Тур"
                            size="xs"
                            w={100}
                            value={String(tourNumber)}
                            onChange={(value) => value && setManualTour(Number(value))}
                            data={format.structure.tours.map(({ number }) => ({ value: String(number), label: `Тур ${number}` }))}
                            allowDeselect={false}
                        />
                    </Group>
                </Group>
                {mapWindow && (
                    <Group justify="space-between" align="center" wrap="nowrap" gap="xs">
                        <Text size="sm" fw={700} lineClamp={1}>
                            {mapWindow.label}
                        </Text>
                        {minutesLeft != null && (
                            <Text className="pc-tabular" fw={800} c="signal" style={{ flexShrink: 0 }}>
                                {minutesLeft} мин
                            </Text>
                        )}
                    </Group>
                )}
                {(activeTournament.schedule_paused_at || activeTournament.schedule_delay_minutes > 0) && (
                    <Text size="xs" c="dimmed">
                        {activeTournament.schedule_paused_at ? 'Пауза' : null}
                        {activeTournament.schedule_paused_at && activeTournament.schedule_delay_minutes > 0
                            ? ' · '
                            : null}
                        {activeTournament.schedule_delay_minutes > 0
                            ? `+${activeTournament.schedule_delay_minutes} мин`
                            : null}
                    </Text>
                )}
                {panel === 'console' && weighMiniId && (
                  <Group justify="space-between" align="center" wrap="nowrap" gap="xs">
                      <Text size="xs" lineClamp={2}>
                          {`Запишется в ${weighLabel}`}
                      </Text>
                      <Button
                          size="compact-xs"
                          variant={stepState.back ? 'filled' : 'default'}
                          color={stepState.back ? 'signal' : undefined}
                          disabled={!canStepBack}
                          onClick={() => setStepState({ key: clockKey, back: !stepState.back })}
                          style={{ flexShrink: 0 }}
                      >
                          Предыдущий мини-тур
                      </Button>
                  </Group>
                )}

                {showOrgZonePicker && (
                    <SegmentedControl
                        fullWidth
                        value={orgZone}
                        onChange={(v) => setOrgZone(v as ZoneCode)}
                        data={[
                            { value: 'A', label: 'Зона A' },
                            { value: 'B', label: 'Зона B' },
                        ]}
                        color={orgZone === 'A' ? 'zoneA' : 'zoneB'}
                    />
                )}

                <Group gap={8} justify="center">
                    <UnstyledButton className={`pc-judge-tab ${panel === 'console' ? 'pc-judge-tab--active' : ''}`} onClick={() => goToPanel('console')}>
                        Пульт
                    </UnstyledButton>
                    <Text c="dimmed" size="sm">
                        ·
                    </Text>
                    <UnstyledButton className={`pc-judge-tab ${panel === 'results' ? 'pc-judge-tab--active' : ''}`} onClick={() => goToPanel('results')}>
                        Журнал
                    </UnstyledButton>
                </Group>
            </Stack>

            <div ref={scrollerRef} className="pc-judge-swipe" onScroll={onScroll} style={{ overflowX: swipeLocked ? 'hidden' : undefined }}>
                <section className="pc-judge-panel">
                    <Stack gap="sm" h="100%">
                        {!weighMiniId ? (
                          <Stack gap="xs" align="start">
                            <Text size="sm" c="dimmed">
                              {inputLocked ? (closed ? 'Турнир завершён. Запись уловов закрыта.' : 'Взвешивание завершено.')
                                : tourMinis.length ? 'Сейчас нет мини-тура для быстрой записи.'
                                  : 'В этом туре нет мини-туров. Проверьте расписание.'}
                            </Text>
                            {!inputLocked && tourMinis.length > 0 && (
                              <Button color="signal" onClick={() => goToPanel('results')}>Добавить улов вручную</Button>
                            )}
                          </Stack>
                        ) : (
                          <>
                            <TextInput
                                placeholder="Поиск команды"
                                leftSection={<IconSearch size={18} />}
                                value={search}
                                onChange={(e) => setSearch(e.currentTarget.value)}
                                size="md"
                            />
                            <div className="pc-judge-team-grid">
                                {zoneEntries.length === 0 ? (
                                    <Text c="dimmed" size="sm" ta="center" py="xl">
                                        {zoned ? `Нет команд в зоне ${zone} для этого тура` : 'Нет команд для этого тура'}
                                    </Text>
                                ) : (
                                    zoneEntries.map((entry) => {
                                        const rows = tourCatches(entry.id, tourNumber, catches, miniTours)
                                        const w = rows.reduce((sum, c) => sum + c.weight_grams, 0)
                                        return (
                                            <UnstyledButton
                                                key={entry.id}
                                                className={`pc-judge-team-btn ${w > 0 ? 'pc-judge-team-btn--done' : ''}`}
                                                onClick={() => {
                                                    if (inputLocked) return
                                                    setEditingMiniTourId(null)
                                                    setEditingEntryId(entry.id)
                                                }}
                                            >
                                                <Text fw={800} size="md" lineClamp={2} ta="center">
                                                    {entryTeamName(entry)}
                                                </Text>
                                                <Text className="pc-tabular" size="sm" c={w > 0 ? 'signal' : 'dimmed'} mt={4}>
                                                    {w > 0 ? `${w} г${rows.length > 1 ? ` · ${rows.length}` : ''}` : '—'}
                                                </Text>
                                            </UnstyledButton>
                                        )
                                    })
                                )}
                            </div>
                          </>
                        )}
                    </Stack>
                </section>

                <section className="pc-judge-panel">
                    <Stack gap="sm" h="100%">
                        <Text fw={700} size="sm">
                            {zoned ? `Журнал зоны ${zone}` : 'Журнал уловов'} · тур {tourNumber}
                        </Text>

                        <Panel
                            p="sm"
                            className="pc-judge-add-catch"
                            style={{
                                borderColor: 'color-mix(in srgb, var(--pc-signal) 40%, var(--pc-line))',
                                background: 'color-mix(in srgb, var(--pc-signal) 8%, var(--pc-panel))',
                            }}
                        >
                            <Stack gap="sm">
                                <div>
                                    <Text fw={800} size="sm">
                                        Добавить улов
                                    </Text>
                                    <Text size="xs" c="dimmed">
                                        Выберите мини-тур и команду, затем введите вес
                                    </Text>
                                </div>
                                {inputLocked ? (
                                    <Text size="sm" c="dimmed">
                                        {closed
                                            ? 'Турнир завершён — запись закрыта.'
                                            : 'Взвешивание завершено. Нажмите «Продолжить взвешивание» выше, чтобы добавить улов.'}
                                    </Text>
                                ) : (
                                    <>
                                        <Select
                                            label="Мини-тур"
                                            placeholder="Выберите МТ"
                                            data={tourMinis.map((m) => ({
                                                value: m.id,
                                                label: `МТ ${m.mini_number}`,
                                            }))}
                                            value={addMiniTourId}
                                            onChange={setAddMiniTourId}
                                            searchable
                                            size="md"
                                        />
                                        <Select
                                            label="Команда"
                                            placeholder="Выберите команду"
                                            data={addTeamOptions}
                                            value={addEntryId}
                                            onChange={setAddEntryId}
                                            searchable
                                            size="md"
                                        />
                                        <Button
                                            color="signal"
                                            size="lg"
                                            fullWidth
                                            disabled={!addMiniTourId || !addEntryId}
                                            onClick={() => {
                                                if (!addMiniTourId || !addEntryId) return
                                                setEditingMiniTourId(addMiniTourId)
                                                setEditingEntryId(addEntryId)
                                            }}
                                        >
                                            Ввести вес
                                        </Button>
                                    </>
                                )}
                            </Stack>
                        </Panel>

                        {deleteMutation.isError && (
                            <Text c="red" size="sm">
                                {(deleteMutation.error as Error).message}
                            </Text>
                        )}
                        {resultGroups.length === 0 ? (
                            <Text c="dimmed" size="sm" ta="center" py="xl">
                                Пока нет записанных весов
                            </Text>
                        ) : (
                            <Stack gap="sm" className="pc-judge-results-list">
                                {resultGroups.map(({ entry, rows, weight }) => (
                                    <Stack key={entry.id} gap={6}>
                                        <Group justify="space-between" wrap="nowrap" gap="xs">
                                            <Text fw={700} lineClamp={1} style={{ minWidth: 0, flex: 1 }}>
                                                {entryTeamName(entry)}
                                            </Text>
                                            <Text fw={800} className="pc-tabular" size="lg">
                                                {weight} г
                                            </Text>
                                        </Group>
                                        {rows.map((row) => {
                                            const authorName =
                                                (row.created_by && authors?.get(row.created_by)?.full_name) || (row.created_by ? row.created_by.slice(0, 8) : '—')
                                            const mini = miniTours.find((item) => item.id === row.mini_tour_id)
                                            return (
                                                <div key={row.id} className="pc-judge-result-row">
                                                    <div className="pc-judge-result-main">
                                                        <Text size="xs" c="dimmed">
                                                            {formatLogTime(row.created_at)}
                                                            {mini ? ` · МТ ${mini.mini_number}` : ''}
                                                            {' · '}
                                                            {authorName}
                                                        </Text>
                                                    </div>
                                                    <Text fw={700} className="pc-tabular">
                                                        {row.weight_grams}
                                                    </Text>
                                                    <Button
                                                        size="compact-sm"
                                                        color="red"
                                                        variant="subtle"
                                                        disabled={inputLocked}
                                                        loading={deleteMutation.isPending && deleteMutation.variables === row.id}
                                                        onClick={() => {
                                                            if (
                                                                !window.confirm(
                                                                    `Удалить фиксацию «${entryTeamName(entry)}» (${row.weight_grams} г)? Сумма пересчитается.`
                                                                )
                                                            ) {
                                                                return
                                                            }
                                                            deleteMutation.mutate(row.id)
                                                        }}
                                                    >
                                                        Удал.
                                                    </Button>
                                                </div>
                                            )
                                        })}
                                    </Stack>
                                ))}
                            </Stack>
                        )}
                    </Stack>
                </section>
            </div>

            {editingEntry && user && !inputLocked && (
                <Stack gap="xs">
                    {speciesOn ? (
                        <Select
                            label="Вид"
                            size="sm"
                            data={speciesList.map((s) => ({ value: s, label: s }))}
                            value={catchSpecies}
                            onChange={setCatchSpecies}
                            allowDeselect={false}
                        />
                    ) : null}
                    <WeightNumpad
                        key={`${editingEntry.id}:${activeEditMiniTourId ?? 'none'}`}
                        subjectName={entryTeamName(editingEntry)}
                        recordedGrams={editingWeight}
                        targetLabel={editTargetLabel}
                        saving={saveMutation.isPending}
                        error={saveMutation.isError ? (saveMutation.error as Error).message : null}
                        onSave={(grams) => {
                            if (!editingEntryId || !activeEditMiniTourId) return
                            saveMutation.mutate({
                                grams,
                                entryId: editingEntryId,
                                miniTourId: activeEditMiniTourId,
                                species: catchSpecies,
                            })
                        }}
                        onClose={() => {
                            saveMutation.reset()
                            setEditingEntryId(null)
                            setEditingMiniTourId(null)
                        }}
                    />
                </Stack>
            )}
        </div>
    )
}
