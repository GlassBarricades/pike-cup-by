import { Button, Stack, Table, Text } from '@mantine/core'
import { formatTournamentDate } from '../../features/tournament/date'
import { buildAthleteExportTable, buildExportMeta, buildTeamExportTable, withProtocolFishCount, type ExportTable } from '../../features/tournament/exportStandings'
import { getFormat, hasJuniorStandings, tourNumbers } from '../../features/tournament/formats'
import type { TournamentResults } from '../../features/tournament/formats/results'
import type { Tournament, TourProtocolResult } from '../../features/tournament/types'

export function BasicProtocol({ tournament, results, protocol }: {
  tournament: Tournament
  results: TournamentResults
  protocol: TourProtocolResult[]
}) {
  const format = getFormat(tournament)
  const tours = tourNumbers(format)
  const fishCount = (id: string, tour: number, personal: boolean) => protocol.find((row) =>
    row.tour_number === tour && (personal ? row.roster_member_id === id : row.entry_id === id && row.roster_member_id === null),
  )?.fish_count ?? null
  const tables: ExportTable[] = []

  if (format.standings.team) {
    const teams = results.engine === 'individual' ? results.teams : results.teams.map((row) => ({
      ...row,
      athleteNames: row.rosterNames,
      athleteIds: [],
      bestTourWeight: Math.max(row.zoneAWeight, row.zoneBWeight),
      lastTourWeight: row.startZone === 'B' ? row.zoneAWeight : row.zoneBWeight,
      tours: tours.map((tour, index) => {
        const zoneA = (row.startZone !== 'B') === (index === 0)
        return { tour, zone: zoneA ? 'A' : 'B', weight: zoneA ? row.zoneAWeight : row.zoneBWeight,
          place: zoneA ? row.zoneAPlace : row.zoneBPlace }
      }),
    }))
    const ordered = [...teams].sort((a, b) => a.finalPlace - b.finalPlace)
    const counts = ordered.map((team) => tours.map((tour) => {
      if (format.participants.catchUnit === 'entry') return fishCount(team.entryId, tour, false)
      const members = team.athleteIds.map((id) => fishCount(id, tour, true))
      return members.length && members.every((count) => count !== null) ? members.reduce<number>((sum, count) => sum + (count ?? 0), 0) : null
    }))
    tables.push(withProtocolFishCount(buildTeamExportTable(ordered, buildExportMeta(tournament, 'team'), tours), counts, tours))
  }

  for (const kind of ['individual', 'juniors'] as const) {
    const enabled = kind === 'individual' ? format.standings.individual : hasJuniorStandings(format)
    if (!enabled) continue
    const athletes = [...(kind === 'individual' ? results.athletes : results.juniors)].sort((a, b) => a.finalPlace - b.finalPlace)
    tables.push(withProtocolFishCount(
      buildAthleteExportTable(athletes, buildExportMeta(tournament, kind), tours, format.structure.zones.length > 0),
      athletes.map((row) => tours.map((tour) => fishCount(row.rosterMemberId, tour, true))),
      tours,
    ))
  }

  return (
    <Stack gap="md">
      <Button className="pc-print-hide" w="fit-content" variant="default" onClick={() => window.print()}>Печать протокола</Button>
      <Text fw={700}>{tournament.name} · {formatTournamentDate(tournament.event_date)}</Text>
      {tables.map((table) => (
        <Stack gap="xs" key={table.meta.standingTitle}>
          <Text fw={700}>{table.meta.standingTitle}</Text>
          <div className="pc-basic-protocol-table">
            <Table withTableBorder>
              <Table.Thead><Table.Tr>{table.headers.map((header) => <Table.Th key={header}>{header}</Table.Th>)}</Table.Tr></Table.Thead>
              <Table.Tbody>{table.rows.map((row, index) => (
                <Table.Tr key={index}>{row.map((cell, column) => <Table.Td key={column}>{cell}</Table.Td>)}</Table.Tr>
              ))}</Table.Tbody>
            </Table>
          </div>
        </Stack>
      ))}
    </Stack>
  )
}
