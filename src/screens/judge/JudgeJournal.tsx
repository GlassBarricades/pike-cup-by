import { useState } from 'react'
import { ActionIcon, Button, Group, Select, Stack, Text } from '@mantine/core'
import { IconPlus, IconTrash, IconX } from '@tabler/icons-react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { deleteCatch } from '../../features/tournament/api'
import { tournamentKeys, useCatchAuthors } from '../../features/tournament/hooks'
import type { CatchRow, MiniTour, ZoneCode } from '../../features/tournament/types'
import { grams, subjectDetail, tourTitle, type JournalGroup, type Subject, type WeighTarget } from './weighing'

type Props = {
  tournamentId: string
  individual: boolean
  zone: ZoneCode
  tour: number
  minis: MiniTour[]
  current: MiniTour | null
  catches: CatchRow[]
  groups: Map<string, JournalGroup>
  subjects: (mini: MiniTour) => Subject[]
  locked: boolean
  onWeigh: (target: WeighTarget) => void
}

const timeFormat = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Europe/Minsk', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
})

export function JudgeJournal({
  tournamentId, individual, zone, tour, minis, current, catches, groups, subjects, locked, onWeigh,
}: Props) {
  const [adding, setAdding] = useState(false)
  const [miniId, setMiniId] = useState<string | null>(null)
  const [subjectId, setSubjectId] = useState<string | null>(null)
  const mini = minis.find((m) => m.id === miniId)
  const options = mini ? subjects(mini) : []
  const selected = options.find((s) => s.id === subjectId)
  const { data: authors } = useCatchAuthors(catches)
  const client = useQueryClient()
  const remove = useMutation({
    mutationFn: deleteCatch,
    onSuccess: () => client.invalidateQueries({ queryKey: tournamentKeys.catches(tournamentId) }),
  })
  const results = [...groups.values()].sort((a, b) =>
    b.items[0].row.created_at.localeCompare(a.items[0].row.created_at))

  return (
    <Stack gap="sm" className="pc-judge-journal">
      <Group justify="space-between" gap="xs">
        <Text fw={700} size="sm">Зона {zone} · {tourTitle(tour)}</Text>
        {!locked && (
          <Button
            variant="default" h={44} size="sm" aria-expanded={adding}
            leftSection={adding ? <IconX size={16}/> : <IconPlus size={16}/>}
            onClick={() => {
              setMiniId(current?.id ?? null)
              setSubjectId(null)
              setAdding(!adding)
            }}
          >{adding ? 'Свернуть' : 'Добавить улов'}</Button>
        )}
      </Group>
      {adding && !locked && (
        <Stack gap="sm" className="pc-judge-add-catch">
          <Select
            label="Мини-тур" placeholder="Выберите МТ" size="md"
            data={minis.map((m) => ({ value: m.id, label: `МТ ${m.mini_number}` }))}
            value={miniId}
            onChange={(v) => {
              setMiniId(v)
              setSubjectId(null)
            }}
          />
          <Select
            label={individual ? 'Спортсмен' : 'Команда'}
            placeholder={mini ? 'Выберите из списка' : 'Сначала мини-тур'}
            disabled={!mini}
            searchable size="md" nothingFoundMessage="Никого не найдено"
            data={options.map((subject) => ({
              value: subject.id, label: [subject.name, subjectDetail(subject)].filter(Boolean).join(' · '),
            }))}
            value={selected?.id ?? null}
            onChange={setSubjectId}
          />
          <Button
            size="md" h={48} disabled={!selected || !mini}
            onClick={() => {
              if (!mini || !selected) return
              setAdding(false)
              onWeigh({ subject: selected, mini, zone, manual: true })
            }}
          >Ввести вес</Button>
        </Stack>
      )}

      {remove.isError && <Text c="red" role="alert">{remove.error.message}</Text>}
      {!results.length && <Text c="dimmed" size="sm" ta="center" py="xl">Пока нет записанных весов</Text>}
      {results.map(({ subject, items, weight }) => (
        <section key={subject.id} className="pc-judge-group">
          <Group wrap="nowrap" gap="sm" p="sm">
            <div className="pc-judge-grow">
              <Text fw={700}>{subject.name}</Text>
              {subject.team && <Text size="xs" c="dimmed">{subject.team}</Text>}
            </div>
            <strong className="pc-tabular">{grams(weight)}</strong>
          </Group>
          {items.map(({ row, subject: who, mini: recorded }) => {
            const author = row.created_by && (authors?.get(row.created_by)?.full_name || row.created_by.slice(0, 8))
            return (
              <div key={row.id} className="pc-judge-result-row">
                <div className="pc-judge-grow">
                  <Text size="sm" fw={600}>
                    {[`МТ ${recorded.mini_number}`, who.sector ? `сектор ${who.sector}` : null,
                      row.species, row.counted === false ? 'вне зачёта' : null].filter(Boolean).join(' · ')}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {[timeFormat.format(new Date(row.created_at)), author].filter(Boolean).join(' · ')}
                  </Text>
                </div>
                <Text fw={700} className="pc-tabular">{grams(row.weight_grams)}</Text>
                {!locked && (
                  <ActionIcon
                    aria-label={`Удалить: ${subject.name}, ${grams(row.weight_grams)}, МТ ${recorded.mini_number}`}
                    color="gray" variant="subtle" size={44}
                    loading={remove.isPending && remove.variables === row.id}
                    disabled={remove.isPending}
                    onClick={() => {
                      if (window.confirm(
                        `Удалить взвешивание «${subject.name}» (${grams(row.weight_grams)}, МТ ${recorded.mini_number})? Сумма пересчитается.`,
                      )) remove.mutate(row.id)
                    }}
                  ><IconTrash size={18}/></ActionIcon>
                )}
              </div>
            )
          })}
        </section>
      ))}
    </Stack>
  )
}
