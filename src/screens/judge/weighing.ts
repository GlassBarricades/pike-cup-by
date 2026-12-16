import { countedSpecies, isAthleteCatch, type TournamentFormat } from '../../features/tournament/formats'
import { physicalZone } from '../../features/tournament/schedule'
import { slipSector } from '../../features/tournament/slips'
import {
  entryTeamColumn, entryTeamName,
  type AthleteDraw, type CatchRow, type MiniTour, type TournamentEntry, type ZoneCode,
} from '../../features/tournament/types'

export type Subject = {
  id: string
  entryId: string
  memberId?: string
  name: string
  team?: string
  sector: number | null
}

export type ZoneData = {
  format: TournamentFormat
  zone: ZoneCode
  zonesOnly: boolean
  entries: TournamentEntry[]
  draws: AthleteDraw[]
}

export function tourTitle(tour: number) {
  return `${['', 'I', 'II', 'III'][tour] ?? tour} тур`
}

export function miniTitle(mini: MiniTour) {
  return `${tourTitle(mini.tour_number)} · МТ ${mini.mini_number}`
}

export function grams(value: number) {
  return `${value.toLocaleString('ru-RU')} г`
}

export function subjectDetail(subject: Subject) {
  return [subject.sector ? `Сектор ${subject.sector}` : null, subject.team].filter(Boolean).join(' · ')
}

export function matchesSearch(subject: Subject, search: string) {
  const needle = search.toLocaleLowerCase('ru').trim()
  return !needle || [subject.name, subject.team, subject.sector && String(subject.sector)]
    .some((value) => value && value.toLocaleLowerCase('ru').includes(needle))
}

// Resolve both the list and manual entry against the exact mini-tour being recorded.
// During a transition this can be the previous tour, with different zone assignments.
export function subjectsForMini(data: ZoneData, mini: MiniTour): Subject[] {
  const { entries, draws, zone, format, zonesOnly } = data
  const { tour_number: tour, mini_number: n } = mini
  if (!isAthleteCatch(format)) {
    return entries
      .filter((entry) => physicalZone(entry.start_zone, tour, format) === zone)
      .map((entry) => ({
        id: entry.id,
        entryId: entry.id,
        name: entryTeamName(entry),
        sector: zonesOnly ? null : slipSector(entry.draw_slip, tour, n),
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'ru'))
  }

  const sectors = new Map(draws
    .filter((draw) => draw.zone === zone && draw.tour_number === tour && draw.mini_number === n)
    .map((draw) => [draw.roster_member_id, draw.sector]))
  return entries
    .flatMap((entry) => (entry.roster ?? [])
      .filter((member) => member.role === 'athlete' && sectors.has(member.id))
      .map((member) => ({
        id: member.id,
        entryId: entry.id,
        memberId: member.id,
        name: member.full_name_snapshot + (member.is_junior ? ' · Юн.' : ''),
        sector: zonesOnly ? null : sectors.get(member.id) || null,
        team: entryTeamColumn(entry),
      })))
    .sort((a, b) => (a.sector ?? 0) - (b.sector ?? 0) || a.name.localeCompare(b.name, 'ru'))
}

export type JournalItem = { row: CatchRow; subject: Subject; mini: MiniTour }
export type JournalGroup = { subject: Subject; items: JournalItem[]; weight: number }

// Search never alters the zone totals or journal. In individual tournaments
// a member can change zones: only include catches for that zone in that mini.
export function zoneJournal(data: ZoneData, minis: MiniTour[], catches: CatchRow[]) {
  const slots = new Map(minis.map((mini) => [mini.id, {
    mini,
    subjects: new Map(subjectsForMini(data, mini).map((subject) => [subject.id, subject])),
  }]))
  const byMember = isAthleteCatch(data.format)
  const groups = new Map<string, JournalGroup>()
  for (const row of catches) {
    const slot = slots.get(row.mini_tour_id)
    const subject = slot?.subjects.get(byMember ? row.roster_member_id ?? '' : row.entry_id)
    if (!subject || !slot || row.entry_id !== subject.entryId) continue
    const group: JournalGroup = groups.get(subject.id) ?? { subject, items: [], weight: 0 }
    group.items.push({ row, subject, mini: slot.mini })
    group.weight += row.weight_grams
    groups.set(subject.id, group)
  }
  for (const group of groups.values()) {
    group.items.sort((a, b) => b.row.created_at.localeCompare(a.row.created_at))
  }
  return groups
}

export function miniWeight(subject: Subject, mini: MiniTour, catches: CatchRow[]) {
  return catches.reduce((sum, row) =>
    row.entry_id === subject.entryId && (!subject.memberId || row.roster_member_id === subject.memberId)
      && row.mini_tour_id === mini.id ? sum + row.weight_grams : sum, 0)
}

// Standard events record weight alone. Only ask for a species if the
// scoring engine would otherwise drop the catch; a sole option is automatic.
export function scoringSpeciesOptions(format: TournamentFormat) {
  const allowed = countedSpecies(format)
  if (!allowed?.length) return null
  const options = format.catch.species.list
  return options.length ? options : allowed
}

// Never default to the first of several species, or carry a previous fish into a new entry.
export function selectedSpecies(options: string[] | null, choice: string | null) {
  if (!options) return null
  if (options.length === 1) return options[0]
  return choice && options.includes(choice) ? choice : null
}

export type WeighTarget = { subject: Subject; mini: MiniTour; zone: ZoneCode; manual: boolean }
export type WeighInput = WeighTarget & { grams: number; species: string | null }

export function describeCatch(input: WeighInput) {
  return [input.subject.name, grams(input.grams), input.species, miniTitle(input.mini)].filter(Boolean).join(' · ')
}

export function matchingNewCatch(
  input: WeighInput, userId: string, previous: Set<string>, rows: CatchRow[],
) {
  return rows.some((row) =>
    !previous.has(row.id) && row.created_by === userId && row.entry_id === input.subject.entryId
    && (row.roster_member_id ?? null) === (input.subject.memberId ?? null)
    && row.mini_tour_id === input.mini.id && row.weight_grams === input.grams
    && (row.species ?? null) === input.species)
}
