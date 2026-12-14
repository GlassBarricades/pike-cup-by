import {useRef, useState} from 'react'
import {Checkbox, Divider, NumberInput, Select, Stack, TextInput,} from '@mantine/core'
import {
  legacyDrawMode,
  type LegacyDrawMode,
  type TournamentFormat,
  usesUniversalScoring,
  usesZones,
  zoneCodes,
} from '../../features/tournament/formats'

function applyLegacyDraw(prev: TournamentFormat, mode: LegacyDrawMode): TournamentFormat['draw'] {
  if (mode === 'none') {
    return {...prev.draw, method: 'none'}
  }
  if (mode === 'pikecup_slips') {
    return {
      ...prev.draw,
      level: 'entry',
      method: 'slips',
      slipPackId: prev.draw.slipPackId ?? 'pikecup',
    }
  }
  return {
    ...prev.draw,
    level: 'athlete',
    method: prev.draw.method === 'none' ? 'slips' : prev.draw.method,
    slipPackId: prev.draw.slipPackId ?? 'boor',
  }
}

export type FormatField =
  | 'tourCount' | `minis:${number}` | 'zones' | 'rotation'
  | 'participantMode' | 'catchUnit' | 'minAthletes' | 'maxAthletes' | 'measure'
  | 'rankingGroup' | 'zeroPlace' | 'teamScore' | 'drawType' | 'drawMethod'
  | 'mapMode' | 'fishingMinutes' | 'moveMinutes'

type Props = {
  forCreation?: boolean
  value: TournamentFormat
  onChange: (next: TournamentFormat) => void
  disabled?: boolean
  structureLocked?: boolean
  zoneModeLocked?: boolean
  filledFields?: ReadonlySet<FormatField>
  emptyFields?: ReadonlySet<FormatField>
  errors?: Readonly<Record<string, string>>
  onFieldFilled?: (field: FormatField, filled: boolean) => void
}

/** Controlled format settings form — shared by tournament and preset editors. */
export function FormatSettingsFields({value, onChange, disabled, structureLocked, zoneModeLocked, filledFields, onFieldFilled, forCreation, emptyFields, errors}: Props) {
  const draft = value
  const zoned = usesZones(draft)
  const previousZoneSettings = useRef<Pick<TournamentFormat, 'structure' | 'scoring' | 'draw'> | null>(null)
  const [zoneInput, setZoneInput] = useState<string | null>(null)
  const isFilled = (field: FormatField) => (!filledFields || filledFields.has(field)) && !emptyFields?.has(field)
  const zonesText = zoneCodes(draft).join(',')

  const patch = (updater: (prev: TournamentFormat) => TournamentFormat) => {
    onChange(updater(draft))
  }

  const setTourMinis = (tourNumber: number, minis: number) => {
    patch((prev) => ({
      ...prev,
      structure: {
        ...prev.structure,
        tours: prev.structure.tours.map((t) => (t.number === tourNumber ? {...t, minis} : t)),
      },
    }))
  }

  return (
    <Stack gap="md">
      <Divider label="Участники" labelPosition="left"/>
      <Select
        label="Режим участников"
        allowDeselect={forCreation ? false : undefined}
        error={errors?.participantMode ?? errors?.['participants.mode']}
        data={[
          {value: 'teams', label: 'Только команды'},
          {value: 'teams_and_solo', label: 'Команды и Личный зачет'},
          {value: 'individual', label: 'Только личный зачёт'},
        ]}
        value={isFilled('participantMode') ? draft.participants.mode : null}
        placeholder="Выберите вариант"
        onChange={(v) => {
          onFieldFilled?.('participantMode', Boolean(v))
          if (!v) return
          patch((prev) => ({
            ...prev,
            ...(forCreation ? {
              scoring: { ...prev.scoring, teamScore: v === 'teams_and_solo' ? 'sum_athlete_places' as const : 'own_places' as const },
              draw: { ...prev.draw, level: v === 'teams' ? 'entry' as const : 'athlete' as const },
            } : {}),
            participants: {
              ...prev.participants,
              ...(forCreation ? { catchUnit: v === 'teams' ? 'entry' as const : 'athlete' as const } : {}),
              mode: v as TournamentFormat['participants']['mode'],
            },
            standings:
              forCreation ? { team: v !== 'individual', individual: v !== 'teams', juniors: false }
              : v === 'individual'
                ? {...prev.standings, team: false, individual: true}
                : prev.standings,
          }))
        }}
        disabled={disabled}
      />
      <Divider label="Структура" labelPosition="left"/>
      {usesUniversalScoring(draft) && (
        <NumberInput
          label="Количество туров"
          error={errors?.tourCount ?? errors?.['structure.tours']}
          min={1}
          max={9}
          allowDecimal={false}
          clampBehavior="strict"
          value={isFilled('tourCount') ? draft.structure.tours.length : ''}
          onChange={(count) => {
            onFieldFilled?.('tourCount', typeof count === 'number')
            if (typeof count !== 'number') return
            for (const tour of draft.structure.tours.slice(count)) {
              onFieldFilled?.(`minis:${tour.number}`, false)
            }
            patch((prev) => {
              const tours = prev.structure.tours.slice(0, count)
              while (tours.length < count) {
                const last = tours[tours.length - 1]
                const number = Array.from({length: 9}, (_, index) => index + 1)
                  .find((candidate) => !tours.some((tour) => tour.number === candidate))
                if (number === undefined) break
                tours.push({number, day: last?.day ?? 1, minis: last?.minis ?? 3})
              }
              return {...prev, structure: {...prev.structure, tours}}
            })
          }}
          disabled={disabled || structureLocked}
        />
      )}
      {isFilled('tourCount') && draft.structure.tours.map(({number, minis}, index) => (
        <NumberInput
          key={number}
          label={`Мини-туров в туре №${number}`}
          error={errors?.[`minis:${number}`] ?? errors?.[`structure.tours.${index}.minis`]}
          min={1}
          max={20}
          allowDecimal={false}
          clampBehavior="strict"
          value={isFilled(`minis:${number}`) ? minis : ''}
          onChange={(next) => {
            onFieldFilled?.(`minis:${number}`, typeof next === 'number')
            if (typeof next === 'number') setTourMinis(number, next)
          }}
          disabled={disabled || structureLocked}
        />
      ))}
      {usesUniversalScoring(draft) && (
        <Checkbox
          label="Использовать зоны"
          error={errors?.['structure.zones'] ?? errors?.['structure.zoneRotation']}
          aria-invalid={Boolean(errors?.['structure.zones'] ?? errors?.['structure.zoneRotation']) || undefined}
          checked={zoned}
          description={zoneModeLocked ? 'Чтобы изменить режим зон, сначала снимите назначения в разделе «Судьи».' : undefined}
          disabled={disabled || zoneModeLocked}
          onChange={(event) => {
            if (!event.currentTarget.checked) {
              if (!forCreation) {
                onFieldFilled?.('zones', false)
                onFieldFilled?.('rotation', false)
                onFieldFilled?.('rankingGroup', false)
                onFieldFilled?.('drawType', false)
                onFieldFilled?.('drawMethod', false)
              }
              previousZoneSettings.current = {structure: draft.structure, scoring: draft.scoring, draw: draft.draw}
              onChange({
                ...draft,
                structure: {...draft.structure, zones: [], zoneRotation: 'fixed'},
                scoring: {...draft.scoring, group: 'tour'},
                draw: {...draft.draw, method: 'none', zonesOnly: false},
              })
              return
            }
            const previous = previousZoneSettings.current
            onChange({
              ...draft,
              structure: {
                ...draft.structure,
                zones: previous?.structure.zones ?? [{code: 'A'}, {code: 'B'}],
                zoneRotation: previous?.structure.zoneRotation ?? (forCreation ? 'fixed' : 'swap_pairs'),
              },
              scoring: {...draft.scoring, group: previous?.scoring.group ?? (forCreation ? 'tour' : 'zone_tour')},
              draw: forCreation ? {...draft.draw, method: 'manual', zonesOnly: true} : previous && previous.draw.level === draft.draw.level ? previous.draw : draft.draw,
            })
          }}
        />
      )}
      {zoned && !forCreation && (
        <>
          <TextInput
            label="Зоны (через запятую)"
            value={zoneInput ?? (isFilled('zones') ? zonesText : '')}
            onBlur={() => setZoneInput(null)}
            onChange={(e) => {
              const text = e.currentTarget.value
              setZoneInput(text)
              const codes = [...new Set(text.split(',').map((code) => code.trim()).filter(Boolean))]
              onFieldFilled?.('zones', codes.length > 0)
              if (!codes.length) return
              patch((prev) => ({
                ...prev,
                structure: {
                  ...prev.structure,
                  zoneRotation: codes.length !== 2 && prev.structure.zoneRotation === 'swap_pairs'
                    ? 'fixed'
                    : prev.structure.zoneRotation,
                  zones: codes.map((code) => {
                    const existing = prev.structure.zones.find((z) => z.code === code)
                    return existing ?? {code, label: `Зона ${code}`}
                  }),
                },
              }))
            }}
            disabled={disabled}
          />
          <Select
            label="Ротация зон"
            data={[
              {value: 'swap_pairs', label: 'Смена пар (A↔B)'},
              {value: 'cycle', label: 'Цикл по зонам'},
              {value: 'fixed', label: 'Фиксированные'},
              {value: 'redraw_each_tour', label: 'Пережеребьёвка каждый тур'},
            ]}
            value={isFilled('rotation') ? draft.structure.zoneRotation : null}
            placeholder="Выберите вариант"
            onChange={(v) => {
              onFieldFilled?.('rotation', Boolean(v))
              if (!v) return
              patch((prev) => ({
                ...prev,
                structure: {
                  ...prev.structure,
                  zoneRotation: v as TournamentFormat['structure']['zoneRotation'],
                },
              }))
            }}
            disabled={disabled}
          />
        </>
      )
      }
      {!forCreation && <>
      <Select
        label="Улов учитывается"
        data={[
          {value: 'entry', label: 'На команду (entry)'},
          {value: 'athlete', label: 'На спортсмена (athlete)'},
        ]}
        value={isFilled('catchUnit') ? draft.participants.catchUnit : null}
        placeholder="Выберите вариант"
        onChange={(v) => {
          onFieldFilled?.('catchUnit', Boolean(v))
          if (!v) return
          patch((prev) => ({
            ...prev,
            participants: {
              ...prev.participants,
              catchUnit: v as TournamentFormat['participants']['catchUnit'],
            },
            draw:
              v === 'entry' && prev.draw.level === 'athlete'
                ? {...prev.draw, level: 'entry'}
                : prev.draw,
          }))
        }}
        disabled={disabled}
      />
      </>}
      <NumberInput
        label="Мин. спортсменов"
        error={errors?.minAthletes ?? errors?.['participants.roster.minAthletes']}
        min={1}
        max={10}
        value={isFilled('minAthletes') ? draft.participants.roster.minAthletes : ''}
        allowDecimal={false}
        clampBehavior="strict"
        onChange={(v) => {
          onFieldFilled?.('minAthletes', typeof v === 'number')
          if (forCreation && typeof v !== 'number') return
          patch((prev) => ({
            ...prev,
            participants: {
              ...prev.participants,
              roster: {...prev.participants.roster, minAthletes: Number(v) || 1},
            },
          }))
        }}
        disabled={disabled}
      />
      <NumberInput
        label="Макс. спортсменов"
        error={errors?.maxAthletes ?? errors?.['participants.roster.maxAthletes']}
        min={1}
        max={10}
        value={isFilled('maxAthletes') ? draft.participants.roster.maxAthletes : ''}
        allowDecimal={false}
        clampBehavior="strict"
        onChange={(v) => {
          onFieldFilled?.('maxAthletes', typeof v === 'number')
          if (forCreation && typeof v !== 'number') return
          patch((prev) => ({
            ...prev,
            participants: {
              ...prev.participants,
              roster: {...prev.participants.roster, maxAthletes: Number(v) || 1},
            },
          }))
        }}
        disabled={disabled}
      />
      <Checkbox
        label="Капитан в заявке"
        checked={draft.participants.roster.captain}
        onChange={(e) => {
          const checked = e.currentTarget.checked
          patch((prev) => ({
            ...prev,
            participants: {
              ...prev.participants,
              roster: {...prev.participants.roster, captain: checked},
            },
          }))
        }}
        disabled={disabled}
      />
      <Checkbox
        label="Представитель в заявке"
        checked={draft.participants.roster.representative}
        onChange={(e) => {
          const checked = e.currentTarget.checked
          patch((prev) => ({
            ...prev,
            participants: {
              ...prev.participants,
              roster: {...prev.participants.roster, representative: checked},
            },
          }))
        }}
        disabled={disabled}
      />
      <Checkbox
        label="Отмечать юниоров"
        checked={draft.participants.juniors.mark}
        onChange={(e) => {
          const checked = e.currentTarget.checked
          patch((prev) => ({
            ...prev,
            participants: {
              ...prev.participants,
              juniors: {...prev.participants.juniors, mark: checked},
            },
          }))
        }}
        disabled={disabled}
      />

      {!forCreation && <>
      <Divider label="Улов" labelPosition="left"/>
      <Select
        label="Единица измерения"
        data={[
          {value: 'weight', label: 'Вес'},
          {value: 'count', label: 'Количество'},
          {value: 'length', label: 'Длина'},
        ]}
        value={isFilled('measure') ? draft.catch.measure : null}
        placeholder="Выберите вариант"
        onChange={(v) => {
          onFieldFilled?.('measure', Boolean(v))
          if (!v) return
          patch((prev) => ({
            ...prev,
            catch: {...prev.catch, measure: v as TournamentFormat['catch']['measure']},
          }))
        }}
        disabled={disabled}
      />
      <NumberInput
        label="Лимит рыб (пусто = без лимита)"
        min={0}
        max={100}
        value={draft.catch.bagLimit ?? ''}
        onChange={(v) => {
          patch((prev) => ({
            ...prev,
            catch: {
              ...prev.catch,
              bagLimit: v === '' || v == null ? null : Number(v),
            },
          }))
        }}
        disabled={disabled}
      />
      <NumberInput
        label="Мин. вес рыбы, г (пусто = без порога)"
        min={0}
        max={50000}
        value={draft.catch.minFishWeightG ?? ''}
        onChange={(v) => {
          patch((prev) => ({
            ...prev,
            catch: {
              ...prev.catch,
              minFishWeightG: v === '' || v == null ? null : Number(v),
            },
          }))
        }}
        disabled={disabled}
      />

      </>}
      <Divider label="Скоринг" labelPosition="left"/>
      {zoned && (
        <Select
          label="С кем сравнивать уловы"
          allowDeselect={forCreation ? false : undefined}
          error={errors?.rankingGroup ?? errors?.['scoring.group']}
          data={[
            {value: 'zone_tour', label: 'С участниками своей зоны'},
            {value: 'tour', label: 'Со всеми участниками тура'},
          ]}
          value={isFilled('rankingGroup') ? draft.scoring.group : null}
          placeholder="Выберите вариант"
          onChange={(v) => {
            onFieldFilled?.('rankingGroup', Boolean(v))
            if (!v) return
            patch((prev) => ({
              ...prev,
              scoring: {...prev.scoring, group: v as TournamentFormat['scoring']['group']},
            }))
          }}
          disabled={disabled}
        />
      )}
      <Select
        label="Место при нулевом улове"
        allowDeselect={forCreation ? false : undefined}
        error={errors?.zeroPlace ?? errors?.['scoring.zeroPlace']}
        data={[
          {value: 'group_size_plus_one', label: 'n + 1'},
          {value: 'group_size', label: 'n'},
        ]}
        value={isFilled('zeroPlace') ? draft.scoring.zeroPlace : null}
        placeholder="Выберите вариант"
        onChange={(v) => {
          onFieldFilled?.('zeroPlace', Boolean(v))
          if (!v) return
          patch((prev) => ({
            ...prev,
            scoring: {
              ...prev.scoring,
              zeroPlace: v as TournamentFormat['scoring']['zeroPlace'],
            },
          }))
        }}
        disabled={disabled}
      />
      <Checkbox
        label="Среднее место при ничьей"
        checked={draft.scoring.tieAverage}
        onChange={(e) => {
          const checked = e.currentTarget.checked
          patch((prev) => ({
            ...prev,
            scoring: {...prev.scoring, tieAverage: checked},
          }))
        }}
        disabled={disabled}
      />
      {forCreation && (
        <Select label="При равной сумме мест" allowDeselect={false}
          data={[
            { value: 'total_weight', label: 'Больше общий вес' },
            { value: 'best_tour_weight', label: 'Больше вес лучшего тура' },
            { value: 'last_tour_weight', label: 'Больше вес последнего тура' },
          ]}
          value={draft.scoring.tiebreakers[0]?.kind}
          onChange={(kind) => {
            if (kind === 'total_weight' || kind === 'best_tour_weight' || kind === 'last_tour_weight') {
              patch((prev) => ({ ...prev, scoring: { ...prev.scoring, tiebreakers: [{ kind }] } }))
            }
          }}
          disabled={disabled}
        />
      )}
      {!forCreation && <>
      <Select
        label="Командный счёт"
        data={[
          {value: 'own_places', label: 'Свои места команды'},
          {value: 'sum_athlete_places', label: 'Сумма мест спортсменов'},
        ]}
        value={isFilled('teamScore') ? draft.scoring.teamScore : null}
        placeholder="Выберите вариант"
        onChange={(v) => {
          onFieldFilled?.('teamScore', Boolean(v))
          if (!v) return
          patch((prev) => ({
            ...prev,
            scoring: {
              ...prev.scoring,
              teamScore: v as TournamentFormat['scoring']['teamScore'],
            },
          }))
        }}
        disabled={disabled}
      />

      <Divider label="Зачёты" labelPosition="left"/>
      <Checkbox
        label="Командный зачёт"
        error={errors?.['standings.team']}
        aria-invalid={Boolean(errors?.['standings.team']) || undefined}
        checked={draft.standings.team}
        onChange={(e) => {
          const checked = e.currentTarget.checked
          patch((prev) => ({
            ...prev,
            standings: {...prev.standings, team: checked},
          }))
        }}
        disabled={disabled || draft.participants.mode === 'individual'}
      />
      <Checkbox
        label="Личный зачёт"
        checked={draft.standings.individual}
        onChange={(e) => {
          const checked = e.currentTarget.checked
          patch((prev) => ({
            ...prev,
            standings: {
              ...prev.standings,
              individual: checked,
              juniors: checked ? prev.standings.juniors : false,
            },
            participants: {
              ...prev.participants,
              juniors: {
                ...prev.participants.juniors,
                separateStandings: checked
                  ? prev.participants.juniors.separateStandings
                  : false,
              },
            },
          }))
        }}
        disabled={disabled}
      />
      <Checkbox
        label="Отдельный зачёт юниоров"
        error={errors?.['standings.juniors']}
        aria-invalid={Boolean(errors?.['standings.juniors']) || undefined}
        description="Две личные таблицы: общая (все, включая юниоров) и юниоры (отдельный пересчёт). Команда из общей лички."
        checked={Boolean(draft.standings.juniors && draft.participants.juniors.separateStandings)}
        onChange={(e) => {
          const checked = e.currentTarget.checked
          patch((prev) => ({
            ...prev,
            standings: {...prev.standings, juniors: checked},
            participants: {
              ...prev.participants,
              juniors: {
                ...prev.participants.juniors,
                mark: checked ? true : prev.participants.juniors.mark,
                separateStandings: checked,
              },
            },
          }))
        }}
        disabled={disabled || !draft.standings.individual}
      />

      </>}
      {zoned && !forCreation && (
        <>
          <Divider label="Жеребьёвка" labelPosition="left"/>
          <Select
            label="Тип жеребьёвки"
            data={[
              {value: 'pikecup_slips', label: 'Бумажки PikeCup'},
              {value: 'per_athlete_sectors', label: 'Секторы спортсменов'},
              {value: 'none', label: 'Без жеребьёвки'},
            ]}
            value={isFilled('drawType') ? legacyDrawMode(draft) : null}
            placeholder="Выберите вариант"
            onChange={(v) => {
              onFieldFilled?.('drawType', Boolean(v))
              if (!v) return
              patch((prev) => ({
                ...prev,
                draw: applyLegacyDraw(prev, v as LegacyDrawMode),
              }))
            }}
            disabled={disabled}
          />
          {(!filledFields || (isFilled('drawType') && draft.draw.method !== 'none')) && (
            <Select
              label="Метод"
              data={[
                {value: 'slips', label: 'Бумажки'},
                {value: 'random', label: 'Случайный'},
                {value: 'manual', label: 'Вручную'},
                {value: 'none', label: 'Нет'},
              ]}
              value={isFilled('drawMethod') ? draft.draw.method : null}
              placeholder="Выберите вариант"
              onChange={(v) => {
                onFieldFilled?.('drawMethod', Boolean(v))
                if (!v) return
                patch((prev) => ({
                  ...prev,
                  draw: {...prev.draw, method: v as TournamentFormat['draw']['method']},
                }))
              }}
              disabled={disabled}
            />
          )}
          <Checkbox
            label="Только зоны (без секторов)"
            checked={draft.draw.zonesOnly}
            onChange={(e) => {
              const checked = e.currentTarget.checked
              patch((prev) => ({
                ...prev,
                draw: {...prev.draw, zonesOnly: checked},
              }))
            }}
            disabled={disabled}
          />
        </>
      )}

      {!forCreation && <>
      <Divider label="Настройка" labelPosition="left"/>
      <Select
        label="Режим карты"
        data={[
          {value: 'schematic', label: 'Схема'},
          {value: 'geo', label: 'Геокарта'},
        ]}
        value={isFilled('mapMode') ? draft.setup.mapMode : null}
        placeholder="Выберите вариант"
        onChange={(v) => {
          onFieldFilled?.('mapMode', Boolean(v))
          if (!v) return
          patch((prev) => ({
            ...prev,
            setup: {...prev.setup, mapMode: v as TournamentFormat['setup']['mapMode']},
          }))
        }}
        disabled={disabled}
      />
      <NumberInput
        label="Минут ловли в мини-туре"
        min={5}
        max={240}
        value={isFilled('fishingMinutes') ? draft.setup.scheduleTemplate.fishingMinutes : ''}
        allowDecimal={false}
        clampBehavior="blur"
        onChange={(v) => {
          onFieldFilled?.('fishingMinutes', typeof v === 'number')
          patch((prev) => ({
            ...prev,
            setup: {
              ...prev.setup,
              scheduleTemplate: {
                ...prev.setup.scheduleTemplate,
                fishingMinutes: Number(v) || 50,
              },
            },
          }))
        }}
        disabled={disabled}
      />
      <NumberInput
        label="Минут перехода"
        min={0}
        max={120}
        value={isFilled('moveMinutes') ? draft.setup.scheduleTemplate.moveMinutes : ''}
        allowDecimal={false}
        clampBehavior="strict"
        onChange={(v) => {
          onFieldFilled?.('moveMinutes', typeof v === 'number')
          patch((prev) => ({
            ...prev,
            setup: {
              ...prev.setup,
              scheduleTemplate: {
                ...prev.setup.scheduleTemplate,
                moveMinutes: Number(v) || 0,
              },
            },
          }))
        }}
        disabled={disabled}
      />
      <TextInput
        label="Старт дня"
        type="time"
        onClick={(e) => e.currentTarget.showPicker?.()}
        value={draft.setup.scheduleTemplate.dayStartTime ?? ''}
        onChange={(e) => {
          const next = e.currentTarget.value
          patch((prev) => ({
            ...prev,
            setup: {
              ...prev.setup,
              scheduleTemplate: {
                ...prev.setup.scheduleTemplate,
                dayStartTime: next || undefined,
              },
            },
          }))
        }}
        disabled={disabled}
      />
      <Checkbox
        label="Подсказка регламента зрителям"
        checked={draft.setup.spectatorRulesHint}
        onChange={(e) => {
          const checked = e.currentTarget.checked
          patch((prev) => ({
            ...prev,
            setup: {...prev.setup, spectatorRulesHint: checked},
          }))
        }}
        disabled={disabled}
      />
      </>}
    </Stack>
  )
}
