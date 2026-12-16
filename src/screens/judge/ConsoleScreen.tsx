import { useCallback, useEffect, useMemo, useState } from 'react'
import { Button, Stack, Text } from '@mantine/core'
import { useAuth } from '../../features/auth/AuthProvider'
import { canManageTournament } from '../../features/auth/permissions'
import { formatTournamentDate, statusLabel } from '../../features/tournament/date'
import { useMyZoneAssignments, useTournaments } from '../../features/tournament/hooks'
import type { ZoneCode } from '../../features/tournament/types'
import { EmptyState } from '../../ui'
import { JudgeBoard } from './JudgeBoard'
import './judge.css'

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

export function ConsoleScreen() {
    const { user, role, loading: authLoading } = useAuth()
    const isOrg = canManageTournament(role)
    const {
        data: assignments = [],
        isPending: assignmentsPending,
        isFetched: assignmentsFetched,
        isError: assignmentsError,
        refetch: refetchAssignments,
    } = useMyZoneAssignments(user?.id)
    const needsOrgFallback = Boolean(isOrg && assignmentsFetched && assignments.length === 0)
    const { data: allTournaments = [], isPending: tournamentsPending, isError: tournamentsError, refetch: refetchTournaments } = useTournaments(
        undefined,
        Boolean(isOrg),
    )
    const [pickedId, setPickedId] = useState<string | null>(() => readConsoleTournamentId())

    const orgOptions = useMemo(
        () => allTournaments.filter((t) => t.status === 'live' || t.status === 'published'),
        [allTournaments],
    )

    const pickTournament = useCallback((id: string) => {
        setPickedId(id)
        writeConsoleTournamentId(id)
    }, [])

    const selectable = useMemo(() => {
        if (assignments.length > 0) {
            return assignments.map((a) => ({
                id: a.tournament_id,
                label: `${formatTournamentDate(a.tournament.event_date)} · ${a.tournament.name} · зона ${a.zone}`,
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
    }, [assignments, orgOptions])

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
        authLoading || !user || assignmentsPending || (needsOrgFallback && tournamentsPending)

    if (loading) {
        return (
            <Text size="sm" c="dimmed" p="md">
                Загрузка пульта…
            </Text>
        )
    }

    if (assignmentsError || (needsOrgFallback && tournamentsError)) {
        return (
            <Stack align="center" gap="sm" p="md">
                <Text role="alert">Не удалось загрузить турниры и назначения.</Text>
                <Button variant="default" onClick={() => {
                    void refetchAssignments()
                    if (isOrg) void refetchTournaments()
                }}>Обновить</Button>
            </Stack>
        )
    }

    if (!isOrg && assignments.length === 0) {
        return (
            <EmptyState
                title="Пульт судьи"
                description="Вас ещё не назначили на зону ни в одном текущем турнире. Попросите организатора добавить вас в «Судьи зон»."
            />
        )
    }

    if (isOrg && assignments.length === 0 && orgOptions.length === 0) {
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

    return (
        <JudgeBoard
            key={`${user.id}:${active.id}:${active.zone ?? 'staff'}`}
            tournament={active.tournament}
            assignedZone={active.zone}
            options={selectable.map((s) => ({ value: s.id, label: s.label }))}
            pickTournament={pickTournament}
        />
    )
}
