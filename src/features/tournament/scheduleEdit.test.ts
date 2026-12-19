import { describe, expect, it } from 'vitest'
import { POSEIDON_CUP_FORMAT } from './formats/presets'
import { draftFromSegments, removeRow } from './scheduleEdit'
import type { ScheduleSegment } from './types'

function seg(
  key: string,
  window_kind: ScheduleSegment['window_kind'],
  start: string,
  end: string,
): ScheduleSegment {
  return {
    id: `id-${key}`,
    tournament_id: 't1',
    key,
    title: key,
    sort_order: 10,
    planned_starts_at: start,
    planned_ends_at: end,
    window_kind,
    move_tour: null,
    move_mini: null,
  }
}

describe('scheduleEdit Poseidon orphans', () => {
  it('locks only format-required fishing windows', () => {
    const segments = [
      seg('tour1_mt1', 'fishing', '2026-12-19T09:30:00+03:00', '2026-12-19T12:00:00+03:00'),
      seg('tour1_mt2', 'fishing', '2026-12-19T12:00:00+03:00', '2026-12-19T13:00:00+03:00'),
      seg('tour2_mt1', 'fishing', '2026-12-19T13:30:00+03:00', '2026-12-19T16:00:00+03:00'),
    ]
    const draft = draftFromSegments(segments, POSEIDON_CUP_FORMAT)
    expect(draft.rows.find((r) => r.key === 'tour1_mt1')?.lockedFishing).toBe(true)
    expect(draft.rows.find((r) => r.key === 'tour2_mt1')?.lockedFishing).toBe(true)
    expect(draft.rows.find((r) => r.key === 'tour1_mt2')?.lockedFishing).toBe(false)

    const withoutOrphan = removeRow(
      draft,
      draft.rows.findIndex((r) => r.key === 'tour1_mt2'),
    )
    expect(withoutOrphan.rows.some((r) => r.key === 'tour1_mt2')).toBe(false)
  })
})
