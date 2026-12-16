import { useEffect, useRef, useState } from 'react'
import { ActionIcon, Button, Group, Stack, Text } from '@mantine/core'
import { IconBackspace, IconX } from '@tabler/icons-react'
import { grams, miniTitle, selectedSpecies, subjectDetail, type WeighInput, type WeighTarget } from './weighing'

type Props = {
  target: WeighTarget
  recordedGrams: number
  species: string[] | null
  minFishWeight: number | null
  changedSlot: boolean
  saving: boolean
  blockedReason: string | null
  onSave: (input: WeighInput) => void
  onClose: () => void
}

const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'back']

export function WeightNumpad({
  target, recordedGrams, species, minFishWeight, changedSlot, saving, blockedReason, onSave, onClose,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [digits, setDigits] = useState('')
  const [choice, setChoice] = useState<string | null>(null)
  const [offline, setOffline] = useState(!navigator.onLine)
  const fish = selectedSpecies(species, choice)
  const value = Number(digits) || 0
  const canSave = value > 0 && (!species || !!fish) && !saving && !blockedReason && !offline
  const { subject, mini, zone } = target
  const detail = subjectDetail(subject)

  useEffect(() => {
    const element = dialog.current!
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    element.showModal()
    const sync = () => setOffline(!navigator.onLine)
    window.addEventListener('offline', sync)
    window.addEventListener('online', sync)
    return () => {
      element.close()
      document.body.style.overflow = overflow
      window.removeEventListener('offline', sync)
      window.removeEventListener('online', sync)
    }
  }, [])

  const press = (key: string) => {
    if (saving) return
    setDigits((prev) => {
      if (key === 'clear') return ''
      if (key === 'back') return prev.slice(0, -1)
      if (prev.length >= 6) return prev
      return prev === '0' ? key : prev + key
    })
  }

  return (
    <dialog
      ref={dialog}
      className="pc-judge-numpad"
      role="dialog"
      aria-label="Ввод веса"
      onCancel={(event) => {
        event.preventDefault()
        if (!saving) onClose()
      }}
      onKeyDown={(event) => {
        if (event.ctrlKey || event.metaKey || event.altKey || event.nativeEvent.isComposing) return
        if (/^\d$/.test(event.key) || event.key === 'Backspace') {
          event.preventDefault()
          press(event.key === 'Backspace' ? 'back' : event.key)
        }
      }}
    >
      <Stack gap="xs">
        <Group align="flex-start" wrap="nowrap" gap="xs">
          <div className="pc-judge-grow">
            <Text size="xs" fw={700} className="pc-judge-accent">
              Зона {zone} · {miniTitle(mini)}
            </Text>
            <Text fw={800} size="lg">{subject.name}</Text>
            {detail && <Text size="sm" c="dimmed">{detail}</Text>}
          </div>
          <ActionIcon size={44} variant="subtle" color="gray" aria-label="Назад" disabled={saving} onClick={onClose}>
            <IconX size={23} />
          </ActionIcon>
        </Group>
        {changedSlot && (
          <Text size="sm" role="status" fw={700}>
            Время сменилось. Запись останется в {miniTitle(mini)}.
          </Text>
        )}

        {species && species.length > 1 && (
          <div role="group" aria-label="Вид рыбы" className="pc-judge-species">
            {species.map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={fish === name}
                disabled={saving}
                onClick={() => setChoice(name)}
              >{name}</button>
            ))}
          </div>
        )}
        {species?.length === 1 && <Text size="sm">Вид рыбы: {fish}</Text>}
        {species?.length === 0 && (
          <Text role="alert" c="red" size="sm">В регламенте не указаны виды рыб. Обратитесь в штаб.</Text>
        )}

        <div>
          <div className="pc-judge-weight-display pc-tabular" aria-live="polite">
            {value.toLocaleString('ru-RU')} <small>г</small>
          </div>
          {value > 0 && minFishWeight != null && value < minFishWeight && (
            <Text size="sm" ta="center" fw={600}>Меньше {grams(minFishWeight)} · вне зачёта</Text>
          )}
          {recordedGrams > 0 && (
            <Text size="sm" c="dimmed" ta="center">Уже в МТ: {grams(recordedGrams)}. Вес прибавится.</Text>
          )}
        </div>

        <div className="pc-judge-keypad">
          {keys.map((key) => (
            <button type="button" key={key} disabled={saving}
              className="pc-judge-key"
              aria-label={key === 'back' ? 'Стереть' : key === 'clear' ? 'Очистить' : undefined}
              onClick={() => press(key)}>
              {key === 'back' ? <IconBackspace size={26} /> : key === 'clear' ? 'C' : key}
            </button>
          ))}
        </div>
        {(blockedReason || offline) && (
          <Text role="alert" size="sm" fw={600} ta="center">
            {blockedReason ?? 'Нет связи. Вес не отправлен. Дождитесь подключения.'}
          </Text>
        )}
        <Button
          className="pc-judge-save"
          size="lg"
          h={52}
          disabled={!canSave}
          loading={saving}
          onClick={() => {
            if (canSave) onSave({ ...target, grams: value, species: fish })
          }}
        >
          {saving ? 'Сохранение…' : species && !fish && species.length > 1
            ? 'Выберите вид рыбы'
            : `Записать${value ? ` +${grams(value)}` : ''}`}
        </Button>
      </Stack>
    </dialog>
  )
}
