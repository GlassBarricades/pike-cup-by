import { useState } from 'react'
import { Button, Drawer, Select, Stack, Text } from '@mantine/core'
import type { Tournament, ZoneCode } from '../../features/tournament/types'
import { VenueMapView } from '../../ui'
import { tourTitle } from './weighing'

type Option = { value: string; label: string }

type Props = {
  onClose: () => void
  tournament: Tournament
  options: Option[]
  pickTournament: (id: string) => void
  zones: ZoneCode[]
  zone: ZoneCode
  pickZone: (zone: ZoneCode) => void
  tours: number[]
  tour: number
  autoLabel: string | null
  pickTour: (value: number | null) => void
  previousLabel: string | null
  choosePrevious: () => void
  refresh: () => void
  refreshing: boolean
  weighingDone: boolean
  finish: (() => void) | null
}

export function JudgeSettings({
  onClose, tournament, options, pickTournament, zones, zone, pickZone, tours, tour,
  autoLabel, pickTour, previousLabel, choosePrevious, refresh, refreshing, weighingDone, finish,
}: Props) {
  const [map, setMap] = useState(false)
  return (
    <Drawer opened onClose={onClose} position="bottom" size="auto" title="Настройки пульта"
      closeButtonProps={{ 'aria-label': 'Закрыть' }}
      styles={{ content: { maxHeight: '90dvh' }, body: { paddingBottom: 'max(1rem,env(safe-area-inset-bottom))' } }}
    >
      <Stack gap="md" maw={560} mx="auto">
        {options.length > 1 ? (
          <Select
            label="Турнир" data={options} value={tournament.id}
            onChange={(v) => { if (v && v !== tournament.id) { onClose(); pickTournament(v) } }}
            searchable allowDeselect={false} size="md"
          />
        ) : <Text fw={700}>{tournament.name}</Text>}
        {zones.length > 1 && (
          <Select
            label="Зона" value={zone} size="md" allowDeselect={false}
            data={zones.map((z) => ({ value: z, label: `Зона ${z}` }))}
            onChange={(v) => { if (v) { pickZone(v as ZoneCode); onClose() } }}
          />
        )}
        {tours.length > 1 && (
          <Select
            label="Тур" size="md" value={String(tour)} allowDeselect={false}
            data={tours.map((number) => ({ value: String(number), label: tourTitle(number) }))}
            onChange={(v) => { if (v) { pickTour(Number(v)); onClose() } }}
          />
        )}
        {autoLabel && (
          <Button size="md" variant="default" onClick={() => { pickTour(null); onClose() }}>
            По расписанию · {autoLabel}
          </Button>
        )}
        {previousLabel && (
          <Button size="md" variant="default" onClick={() => { choosePrevious(); onClose() }}>
            Записать в {previousLabel}
          </Button>
        )}
        {tournament.map_mode === 'geo' && tournament.venue_map && (
          <>
            <Button size="md" variant="default" onClick={() => setMap(!map)}>
              {map ? 'Скрыть карту площадки' : 'Карта площадки'}
            </Button>
            {map && <VenueMapView venueMap={tournament.venue_map} height={220} />}
          </>
        )}
        <Button size="md" variant="default" loading={refreshing} onClick={() => { refresh(); onClose() }}>
          Обновить данные
        </Button>
        {finish && (
          <Button size="md" variant="light" color={weighingDone ? 'teal' : 'red'}
            onClick={() => {
              if (!weighingDone && !window.confirm(`Закончить взвешивание зоны ${zone} для всех судей?`)) return
              finish()
              onClose()
            }}>
            {weighingDone ? 'Продолжить взвешивание' : 'Закончить взвешивание'}
          </Button>
        )}
      </Stack>
    </Drawer>
  )
}
