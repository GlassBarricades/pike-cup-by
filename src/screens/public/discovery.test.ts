import { describe, expect, it } from 'vitest'
import type { League, ScheduleSegment, Tournament } from '../../features/tournament/types'
import { discoveryRows, filterDiscovery, getDiscoveryStage } from './discovery'

const now = new Date('2026-03-07T10:00:00Z')
const event = (id: string, date: string, status: Tournament['status'] = 'published') => ({
  id, name: id, event_date: date, location: 'Озеро Лесное', status,
  league_id: null, schedule_delay_minutes: 0,
}) as Tournament
const segment = {
  tournament_id: 'today', sort_order: 1, planned_starts_at: '2026-03-07T09:00:00Z',
  planned_ends_at: '2026-03-07T11:00:00Z',
} as ScheduleSegment

describe('spectator discovery', () => {
  it('puts a current event before the nearest upcoming one, then latest results, never a draft', () => {
    const rows = discoveryRows([
      event('far', '2027-01-10'), event('draft', '2026-03-07', 'draft'),
      event('old', '2024-01-01', 'finished'), event('missing schedule', '2025-01-01'),
      event('near', '2026-03-08'), event('recent', '2026-02-01', 'finished'),
      event('today', '2026-03-07'),
    ], [segment], now)
    expect(rows.map(row => row.tournament.id)).toEqual(['today', 'near', 'far', 'recent', 'old', 'missing schedule'])
    expect(rows[0].stage).toBe('live')
  })

  it('honours schedules, finish, delay and pause, with a fallback for missing segments', () => {
    const t = event('today', '2026-03-07', 'live')
    expect(getDiscoveryStage(t, [], now)).toBe('live')
    expect(getDiscoveryStage({ ...t, status: 'published' }, [], now)).toBe('registration')
    expect(getDiscoveryStage({ ...t, status: 'finished' }, [segment], now)).toBe('completed')
    expect(getDiscoveryStage({ ...t, schedule_delay_minutes: 80 }, [segment], now)).toBe('registration')
    const after = new Date('2026-03-07T11:00:00Z')
    expect(getDiscoveryStage(t, [segment], after)).toBe('completed')
    expect(getDiscoveryStage({ ...t, schedule_paused_at: now.toISOString() }, [segment], after)).toBe('live')
  })

  it('interprets an event date in Minsk, not the viewer’s timezone', () => {
    const eventDay = event('march 7', '2026-03-07')
    expect(discoveryRows([eventDay], [], new Date('2026-03-07T21:00:00Z'))[0].group).toBe('undated')
  })

  it('combines festival or league, year, and text across name, league and location', () => {
    const leagues = [{ id: 'a', name: 'Брестская лига', short_name: 'БЛ' }] as League[]
    const rows = discoveryRows([
      { ...event('Щука', '2026-03-08'), league_id: 'a' },
      event('Речные рыбы', '2026-03-09'), event('Речные рыбы', '2027-04-04'),
    ], [], now)
    const search = (q: string, year: string, series: string) => filterDiscovery(rows, leagues, { q, year, series })
    expect(search('БРЕСТ   щука Лёсное', '2026', 'a')).toHaveLength(1)
    expect(search('речные', '2026', 'festivals')).toHaveLength(1)
    expect(search('щука', '', 'festivals')).toHaveLength(0)
    expect(search('лесное', '', '')).toHaveLength(3)
  })
})
