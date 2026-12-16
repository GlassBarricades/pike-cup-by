import { getCompetitionStage, type CompetitionStage } from '../../features/tournament/schedule'
import type { League, ScheduleSegment, Tournament } from '../../features/tournament/types'

export type DiscoveryRow = {
  tournament: Tournament
  stage: CompetitionStage
  group: 'live' | 'upcoming' | 'results' | 'undated'
}

export function getDiscoveryStage(tournament: Tournament, segments: ScheduleSegment[], now: Date): CompetitionStage {
  // A published schedule is more precise than a manual flag left over from a previous round.
  if (!segments.length && tournament.status === 'live') return 'live'
  return getCompetitionStage(tournament, segments, now)
}

const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Minsk', dateStyle: 'short' })
const order = { live: 0, upcoming: 1, results: 2, undated: 3 }

export function discoveryRows(tournaments: Tournament[], segments: ScheduleSegment[], now: Date): DiscoveryRow[] {
  const byId = new Map<string, ScheduleSegment[]>()
  for (const segment of segments) {
    const list = byId.get(segment.tournament_id) ?? []
    list.push(segment)
    byId.set(segment.tournament_id, list)
  }
  const today = day.format(now)
  const rows: DiscoveryRow[] = []
  for (const tournament of tournaments) {
    if (tournament.status === 'draft') continue
    const schedule = byId.get(tournament.id) ?? []
    const stage = getDiscoveryStage(tournament, schedule, now)
    // Missing schedules do not prove that last year's event is still taking registrations.
    const group = stage === 'live' ? 'live' : stage === 'completed' ? 'results'
      : !schedule.length && tournament.event_date < today ? 'undated' : 'upcoming'
    rows.push({ tournament, stage, group })
  }
  return rows.sort((a, b) => {
    const priority = order[a.group] - order[b.group]
    if (priority) return priority
    const byDate = a.tournament.event_date.localeCompare(b.tournament.event_date)
    return (a.group === 'upcoming' ? byDate : -byDate) || a.tournament.name.localeCompare(b.tournament.name, 'ru')
  })
}

const normalize = (value: string) => value.toLocaleLowerCase('ru').replace(/ё/g, 'е').trim()

export function filterDiscovery(
  rows: DiscoveryRow[], leagues: League[], { q, year, series }: { q: string; year: string; series: string },
) {
  const names = new Map(leagues.map(l => [l.id, l.name + ' ' + l.short_name]))
  const words = normalize(q).split(/\s+/).filter(Boolean)
  return rows.filter(({ tournament: t }) => {
    if (year && year !== t.event_date.slice(0, 4)) return false
    if (series && series !== (t.league_id ?? 'festivals')) return false
    const haystack = normalize([t.name, t.location, t.league_id ? names.get(t.league_id) : 'Фестиваль'].join(' '))
    return words.every(word => haystack.includes(word))
  })
}
