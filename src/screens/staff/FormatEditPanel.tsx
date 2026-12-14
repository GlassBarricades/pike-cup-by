import { useEffect, useMemo, useState } from 'react'
import {
  Alert,
  Button,
  Group,
  Select,
  Stack,
  Text,
  TextInput,
} from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  diffFormatPaths,
  useCreateFormatPreset,
  useFormatPresets,
  useUpdateFormatPreset,
} from '../../features/formatPresets'
import { updateTournamentFormat } from '../../features/tournament/api'
import {
  cloneFormat,
  FORMAT_PRESETS,
  formatSummary,
  usesUniversalScoring,
  type TournamentFormat,
} from '../../features/tournament/formats'
import { slugifyLeagueName } from '../../features/tournament/leagueLabels'
import { invalidateTournamentCard, invalidateTournamentLists, useCatches, useSegments, useTourProtocol, useZoneJudges } from '../../features/tournament/hooks'
import type { Tournament } from '../../features/tournament/types'
import { Panel, SectionTitle } from '../../ui'
import { FormatSettingsFields } from './FormatSettingsFields'

const CUSTOM = 'custom'

export function FormatEditPanel({ tournament }: { tournament: Tournament }) {
  const queryClient = useQueryClient()
  const segments = useSegments(tournament.id)
  const judges = useZoneJudges(tournament.id)
  const { data: catches = [] } = useCatches(tournament.id)
  const { data: dbPresets = [] } = useFormatPresets()
  const createPreset = useCreateFormatPreset()
  const updatePreset = useUpdateFormatPreset()
  const protocol = useTourProtocol(tournament.id)
  const locked = catches.length > 0 || !protocol.isSuccess || protocol.data.length > 0
  const currentPreset = tournament.format_preset_id ?? FORMAT_PRESETS.find((preset) =>
    diffFormatPaths(tournament.format, preset.format).length === 0)?.id ?? CUSTOM
  const [draft, setDraft] = useState<TournamentFormat>(() => cloneFormat(tournament.format))
  const [presetId, setPresetId] = useState<string>(currentPreset)
  const [showNewPreset, setShowNewPreset] = useState(false)
  const [newPresetName, setNewPresetName] = useState('')
  const [newPresetSlug, setNewPresetSlug] = useState('')

  const presetOptions = [
    ...dbPresets.map((p) => ({ value: p.id, label: p.name })),
    ...FORMAT_PRESETS.filter((p) => currentPreset === p.id || !dbPresets.some((row) => row.slug === p.id))
      .map((p) => ({ value: p.id, label: p.label })),
    { value: CUSTOM, label: 'Свой' },
  ]

  const selectedDbPreset = useMemo(
    () => dbPresets.find((p) => p.id === presetId) ?? null,
    [dbPresets, presetId],
  )

  const selectedFormat = useMemo(() => {
    if (selectedDbPreset) return selectedDbPreset.format
    const code = FORMAT_PRESETS.find((p) => p.id === presetId)
    return code?.format ?? null
  }, [presetId, selectedDbPreset])

  const diffPaths = useMemo(() => {
    if (!selectedFormat || presetId === CUSTOM) return []
    return diffFormatPaths(draft, selectedFormat)
  }, [draft, selectedFormat, presetId])

  useEffect(() => {
    setDraft(cloneFormat(tournament.format))
    setPresetId(currentPreset)
  }, [tournament.id, tournament.format, currentPreset])

  const summary = useMemo(() => formatSummary(draft), [draft])

  const structureLocked = !segments.isSuccess || segments.data.length > 0
  const structureChanged = diffFormatPaths(draft.structure.tours, tournament.format.structure.tours).length > 0
  const cannotSaveStructure = usesUniversalScoring(draft) && structureLocked && structureChanged
  const savedPresetId = selectedDbPreset && diffPaths.length === 0 ? selectedDbPreset.id : null
  const hasChanges = diffFormatPaths(draft, cloneFormat(tournament.format)).length > 0 ||
    (presetId !== (tournament.format_preset_id ?? CUSTOM) && savedPresetId !== (tournament.format_preset_id ?? null))

  const saveMutation = useMutation({
    mutationFn: () =>
      updateTournamentFormat(tournament.id, draft, {
        formatPresetId: savedPresetId,
      }),
    onSuccess: async () => {
      await invalidateTournamentLists(queryClient)
      await invalidateTournamentCard(queryClient, tournament.id)
    },
  })

  const applyPreset = (id: string) => {
    setPresetId(id)
    if (id === CUSTOM) {
      setDraft((prev) => ({ ...prev, scoring: { ...prev.scoring, algorithm: 'universal' } }))
      return
    }
    const db = dbPresets.find((p) => p.id === id)
    if (db) {
      setDraft(cloneFormat(db.format))
      return
    }
    const code = FORMAT_PRESETS.find((p) => p.id === id)
    if (code) setDraft(cloneFormat(code.format))
  }

  const openNewPresetForm = () => {
    const base = `Формат ${tournament.name}`
    setNewPresetName(base)
    setNewPresetSlug(slugifyLeagueName(base) || `format-${Date.now().toString(36)}`)
    setShowNewPreset(true)
  }

  return (
    <Stack gap="md">
      <Panel>
        <Stack gap="md">
          <SectionTitle>Формат соревнования</SectionTitle>
          <Text size="sm" c="dimmed">
            {summary}
          </Text>
          {locked && (
            <Alert color="yellow" title="Формат заблокирован">
              Уже есть уловы. Чтобы менять формат, удалите уловы этого турнира.
            </Alert>
          )}
          <Select
            label="Пресет"
            data={presetOptions}
            value={presetId}
            onChange={(v) => v && applyPreset(v)}
            disabled={locked}
            searchable
          />
          {presetId !== CUSTOM && diffPaths.length > 0 && (
            <Alert color="yellow" title="Отличается от пресета">
              Черновик отличается от выбранного пресета ({diffPaths.length}{' '}
              {diffPaths.length === 1 ? 'поле' : 'полей'}).
            </Alert>
          )}
          <Group gap="xs" wrap="wrap">
            <Button size="xs" variant="light" color="gray" disabled={locked} onClick={openNewPresetForm}>
              Сохранить как новый пресет
            </Button>
            <Button
              size="xs"
              variant="light"
              color="gray"
              disabled={locked || !selectedDbPreset || selectedDbPreset.is_system}
              loading={updatePreset.isPending}
              onClick={() => {
                if (!selectedDbPreset) return
                updatePreset.mutate({
                  id: selectedDbPreset.id,
                  patch: { format: draft },
                })
              }}
            >
              Обновить пресет
            </Button>
          </Group>
          {showNewPreset && (
            <Stack gap="xs">
              <TextInput
                label="Название пресета"
                value={newPresetName}
                onChange={(e) => {
                  const next = e.currentTarget.value
                  setNewPresetName(next)
                  if (!newPresetSlug || newPresetSlug === slugifyLeagueName(newPresetName)) {
                    setNewPresetSlug(slugifyLeagueName(next) || `format-${Date.now().toString(36)}`)
                  }
                }}
              />
              <TextInput
                label="Slug"
                value={newPresetSlug}
                onChange={(e) => setNewPresetSlug(e.currentTarget.value.toLowerCase())}
              />
              {createPreset.isError && (
                <Text size="sm" c="red">
                  {(createPreset.error as Error).message}
                </Text>
              )}
              <Group gap="xs">
                <Button
                  size="xs"
                  color="signal"
                  disabled={!newPresetName.trim() || !newPresetSlug.trim()}
                  loading={createPreset.isPending}
                  onClick={() => {
                    createPreset.mutate(
                      {
                        name: newPresetName.trim(),
                        slug: newPresetSlug.trim(),
                        format: draft,
                      },
                      {
                        onSuccess: (created) => {
                          setPresetId(created.id)
                          setShowNewPreset(false)
                        },
                      },
                    )
                  }}
                >
                  Создать пресет
                </Button>
                <Button size="xs" variant="subtle" color="gray" onClick={() => setShowNewPreset(false)}>
                  Отмена
                </Button>
              </Group>
            </Stack>
          )}
          {updatePreset.isError && (
            <Text size="sm" c="red">
              {(updatePreset.error as Error).message}
            </Text>
          )}

          <FormatSettingsFields
            value={draft}
            onChange={setDraft}
            structureLocked={usesUniversalScoring(draft) && structureLocked}
            zoneModeLocked={(judges.data?.length ?? 0) > 0}
            disabled={locked}
          />
        </Stack>
      </Panel>
      {!locked && (hasChanges || saveMutation.isPending || saveMutation.isError) && (
        <Panel style={{ position: 'sticky', bottom: 'env(safe-area-inset-bottom, 0px)', zIndex: 2 }}>
          <Group justify="space-between">
            {cannotSaveStructure && <Text size="sm" c="dimmed">Туры нельзя менять после создания расписания.</Text>}
            {saveMutation.isError && <Text size="sm" c="red">{saveMutation.error.message}</Text>}
            <Button color="signal" ml="auto" disabled={cannotSaveStructure} loading={saveMutation.isPending} onClick={() => saveMutation.mutate()}>
              Сохранить формат
            </Button>
          </Group>
        </Panel>
      )}
    </Stack>
  )
}
