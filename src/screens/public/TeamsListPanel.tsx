import { useMemo, useState } from 'react'
import {
  Button,
  Group,
  Modal,
  Stack,
  Text,
  TextInput,
  Title,
  UnstyledButton,
} from '@mantine/core'
import { IconPlus, IconSearch } from '@tabler/icons-react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Panel } from '../../ui'
import { useAuth } from '../../features/auth/AuthProvider'
import { canManageTournament } from '../../features/auth/permissions'
import { createTeam } from '../../features/tournament/api'
import { tournamentKeys, useAthletesCatalog, useTeamsCatalog } from '../../features/tournament/hooks'

export function TeamsListPanel() {
  const { teamId } = useParams()
  const { data: teams = [], isLoading, isError, refetch } = useTeamsCatalog()
  const { role } = useAuth()
  const canEdit = canManageTournament(role)
  const [q, setQ] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [name, setName] = useState('')
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  // Share the directory cache instead of fetching every team's roster separately.
  const catalog = useAthletesCatalog()
  const rows = useMemo(() => {
    const rosters = new Map<string, string[]>()
    for (const athlete of catalog.data ?? []) {
      const teamId = athlete.current_team_id
      if (!teamId) continue
      const names = rosters.get(teamId) ?? []
      names.push(athlete.full_name)
      rosters.set(teamId, names)
    }
    return teams.map(team => ({ team, roster: rosters.get(team.id)?.join(' · ') ?? '' }))
  }, [teams, catalog.data])

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase()
    if (!needle) return rows
    return rows.filter(
      ({ team, roster }) =>
        team.name.toLowerCase().includes(needle) || roster.toLowerCase().includes(needle),
    )
  }, [rows, q])

  const createMutation = useMutation({
    mutationFn: () => createTeam(name),
    onSuccess: async (created) => {
      setName('')
      setCreateOpen(false)
      await queryClient.invalidateQueries({ queryKey: tournamentKeys.teams })
      navigate(`/teams/${created.id}`)
    },
  })

  return (
    <Stack gap="sm">
      <Group justify="space-between" align="flex-start">
        <div>
          <Title order={2}>Команды</Title>
          <Text size="sm" c="dimmed" mt={4}>
            {teams.length} в справочнике
          </Text>
        </div>
        {canEdit && (
          <Button
            color="signal"
            size="compact-md"
            leftSection={<IconPlus size={16} />}
            onClick={() => setCreateOpen(true)}
          >
            Добавить
          </Button>
        )}
      </Group>

      <TextInput
        aria-label="Поиск команд"
        placeholder="Команда или фамилия рыбака"
        leftSection={<IconSearch size={16} />}
        value={q}
        onChange={(e) => setQ(e.currentTarget.value)}
      />

      {isLoading && <Text c="dimmed">Загрузка…</Text>}

      {catalog.isLoading && !isLoading && <Text role="status" c="dimmed">Загружаем составы…</Text>}
      {(isError || catalog.isError) && (
        <Group gap="xs">
          <Text size="sm">{isError ? 'Не удалось загрузить команды.' : 'Составы команд не загрузились.'}</Text>
          <Button size="sm" variant="light" onClick={() => {
            if (isError) void refetch()
            if (catalog.isError) void catalog.refetch()
          }}>Повторить</Button>
        </Group>
      )}
      <Panel p={0}>
        {filtered.map(({ team, roster }, i) => {
          const active = team.id === teamId
          return (
            <UnstyledButton
              key={team.id}
              component={Link}
              to={`/teams/${team.id}`}
              px="sm"
              py={10}
              style={{
                display: 'block',
                width: '100%',
                borderBottom:
                  i < filtered.length - 1 ? '1px solid var(--pc-hairline)' : undefined,
                borderLeft: active
                  ? '3px solid var(--mantine-color-depth-5)'
                  : '3px solid transparent',
                background: active
                  ? 'color-mix(in srgb, var(--mantine-color-depth-5) 10%, transparent)'
                  : 'transparent',
              }}
            >
              <Text fw={700} size="sm" truncate>
                {team.name}
              </Text>
              <Text size="xs" c="dimmed" lineClamp={2}>
                {roster || (catalog.isSuccess ? 'Состав не указан' : '')}
              </Text>
            </UnstyledButton>
          )
        })}
        {!isLoading && !isError && catalog.isSuccess && filtered.length === 0 && (
          <Text c="dimmed" size="sm" p="sm">
            Ничего не найдено
          </Text>
        )}
      </Panel>

      <Modal opened={createOpen} onClose={() => setCreateOpen(false)} title="Новая команда" centered>
        <Stack gap="sm">
          <TextInput label="Название" value={name} onChange={(e) => setName(e.currentTarget.value)} />
          {createMutation.isError && (
            <Text c="red" size="sm">
              {(createMutation.error as Error).message}
            </Text>
          )}
          <Button
            color="signal"
            disabled={!name.trim()}
            loading={createMutation.isPending}
            onClick={() => createMutation.mutate()}
          >
            Создать
          </Button>
        </Stack>
      </Modal>
    </Stack>
  )
}
