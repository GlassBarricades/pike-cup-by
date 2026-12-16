import { useState } from 'react'
import {
  Anchor,
  Badge,
  Button,
  Checkbox,
  Group,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core'
import { Panel, SectionTitle } from '../../ui'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../features/auth/AuthProvider'
import { canManageTournament } from '../../features/auth/permissions'
import { deleteAthlete, updateAthlete } from '../../features/tournament/api'
import { formatTournamentDate } from '../../features/tournament/date'
import {
  tournamentKeys,
  useAthlete,
  useAthleteHistory,
  useAthleteTournaments,
  useAthletesCatalog,
} from '../../features/tournament/hooks'

export function AthleteDetailScreen() {
  const { athleteId } = useParams()
  const source = useAthlete(athleteId)
  const { data: athlete, isLoading } = source
  const catalogQuery = useAthletesCatalog()
  const { data: catalog = [] } = catalogQuery
  const { data: history = [] } = useAthleteHistory(athleteId)
  const events = useAthleteTournaments(athleteId)
  const { data: appearances = [] } = events
  const { role } = useAuth()
  const canEdit = canManageTournament(role)
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  const withTeam = catalog.find((a) => a.id === athleteId)
  const [editingId, setEditingId] = useState<string | null>(null)
  const editing = editingId === athleteId
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [isJunior, setIsJunior] = useState(false)

  const saveMutation = useMutation({
    mutationFn: () => updateAthlete(athleteId!, { fullName, phone, isJunior }),
    onSuccess: async () => {
      setEditingId(null)
      await queryClient.invalidateQueries({ queryKey: ['athlete', athleteId] })
      await queryClient.invalidateQueries({ queryKey: tournamentKeys.athletes })
    },
  })

  const deleteMutation = useMutation({
    mutationFn: () => deleteAthlete(athleteId!),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: tournamentKeys.athletes })
      navigate('/people')
    },
  })

  if (isLoading) return <Text c="dimmed">Загрузка…</Text>
  if (source.isError && !athlete) {
    return <Button variant="light" onClick={() => void source.refetch()}>Не удалось загрузить рыбака. Повторить</Button>
  }
  if (!athlete) {
    return (
      <Stack gap="sm">
        <Text>Рыбак не найден</Text>
        <Anchor component={Link} to="/people" c="depth">
          К списку
        </Anchor>
      </Stack>
    )
  }

  return (
    <Stack gap="lg">
      <Anchor component={Link} to="/people" size="sm" c="dimmed" hiddenFrom="md">
        ← Все рыбаки
      </Anchor>

      <Group justify="space-between" align="flex-start">
        <div>
          <Group gap="sm" align="center">
            <Title order={2}>{athlete.full_name}</Title>
            {athlete.is_junior && (
              <Badge color="teal" variant="light">
                Юниор
              </Badge>
            )}
          </Group>
          {catalogQuery.isLoading ? (
            <Text size="sm" c="dimmed">Загружаем команду…</Text>
          ) : catalogQuery.isError ? (
            <Button variant="subtle" onClick={() => void catalogQuery.refetch()}>Загрузить команду</Button>
          ) : withTeam?.current_team_name ? (
            <Text mt={4}>
              Команда:{' '}
              <Anchor component={Link} to={`/teams/${withTeam.current_team_id}`} c="depth">
                {withTeam.current_team_name}
              </Anchor>
            </Text>
          ) : (
            <Badge mt={8} color="gray" variant="light">
              Сейчас без команды
            </Badge>
          )}
          {canEdit && athlete.phone && (
            <Text size="sm" c="dimmed" mt={4}>
              {athlete.phone}
            </Text>
          )}
        </div>
        {canEdit && !editing && (
          <Group gap="xs">
            <Button variant="light" color="signal" onClick={() => {
              setFullName(athlete.full_name)
              setPhone(athlete.phone ?? '')
              setIsJunior(Boolean(athlete.is_junior))
              setEditingId(athlete.id)
            }}>
              Изменить
            </Button>
            <Button
              variant="light"
              color="red"
              loading={deleteMutation.isPending}
              onClick={() => {
                const teamNote = withTeam?.current_team_name
                  ? ` Он будет убран из команды «${withTeam.current_team_name}».`
                  : ''
                if (
                  !window.confirm(
                    `Удалить рыбака «${athlete.full_name}»?${teamNote} Снимки в протоколах турниров сохранятся.`,
                  )
                ) {
                  return
                }
                deleteMutation.mutate()
              }}
            >
              Удалить
            </Button>
          </Group>
        )}
      </Group>
      {deleteMutation.isError && (
        <Text c="red" size="sm">
          {(deleteMutation.error as Error).message}
        </Text>
      )}

      {canEdit && editing && (
        <Panel p="md">
          <Stack gap="sm">
            <TextInput label="ФИО" value={fullName} onChange={(e) => setFullName(e.currentTarget.value)} />
            <TextInput label="Телефон" value={phone} onChange={(e) => setPhone(e.currentTarget.value)} />
            <Checkbox
              label="Юниор"
              checked={isJunior}
              onChange={(e) => setIsJunior(e.currentTarget.checked)}
            />
            <Group>
              <Button
                color="signal"
                loading={saveMutation.isPending}
                disabled={!fullName.trim()}
                onClick={() => saveMutation.mutate()}
              >
                Сохранить
              </Button>
              <Button variant="subtle" onClick={() => setEditingId(null)}>
                Отмена
              </Button>
            </Group>
          </Stack>
        </Panel>
      )}

      <Stack gap="xs">
        <SectionTitle>Турниры</SectionTitle>
        {events.isLoading && <Text size="sm" c="dimmed">Загружаем турниры…</Text>}
        {events.isError && <Button variant="light" onClick={() => void events.refetch()}>Загрузить турниры ещё раз</Button>}
        {events.isSuccess && appearances.length === 0 && (
          <Text c="dimmed" size="sm">
            Участий в турнирах пока нет
          </Text>
        )}
        {appearances.map((a) => (
          <Panel key={`${a.entryId}-${a.tournament?.id}`} p="sm">
            {a.tournament ? (
              <Anchor component={Link} to={`/live/t/${a.tournament.id}/team/${a.entryId}`} fw={700} c="depth">
                {a.tournament.name}
              </Anchor>
            ) : (
              <Text fw={700}>Турнир</Text>
            )}
            <Text size="sm" c="dimmed">
              {a.tournament ? formatTournamentDate(a.tournament.event_date) : '—'} · {a.teamName}
            </Text>
            <Text size="xs" c="dimmed">
              В протоколе: {a.fullNameSnapshot}
            </Text>
          </Panel>
        ))}
      </Stack>

      {(canEdit || history.length > 0) && (
        <details open={canEdit}>
          <summary style={{ cursor: 'pointer', paddingBlock: 10 }}>История команд</summary>
          <Stack gap="xs">
            {history.length === 0 && <Text c="dimmed" size="sm">Пока нет записей</Text>}
            {history.map((m) => (
              <Group
                key={m.id}
                justify="space-between"
                wrap="nowrap"
                py={6}
                style={{ borderBottom: '1px solid var(--pc-hairline)' }}
              >
                <Anchor component={Link} to={`/teams/${m.team_id}`} size="sm" c="depth">
                  {m.team?.name ?? 'Команда'}
                </Anchor>
                <Text size="xs" c="dimmed">
                  {formatShort(m.started_at)}
                  {m.ended_at ? ` — ${formatShort(m.ended_at)}` : ' — сейчас'}
                </Text>
              </Group>
            ))}
          </Stack>
        </details>
      )}
      {canEdit && withTeam?.current_team_id && (
        <Button component={Link} to={`/teams/${withTeam.current_team_id}`} variant="light" color="signal">
          Управление составом команды
        </Button>
      )}
    </Stack>
  )
}

function formatShort(iso: string) {
  return new Date(iso).toLocaleDateString('ru-RU')
}
