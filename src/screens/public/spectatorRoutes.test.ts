import { describe, expect, it } from 'vitest'
import { defaultSpectatorTab, legacySpectatorTarget } from './spectatorRoutes'

describe('public tournament links', () => {
  it('uses the single event entry and selects the useful default by phase', () => {
    expect(legacySpectatorTarget({ tournamentId: 'old-id' })).toBe('/live/t/old-id')
    expect(['registration', 'live', 'completed'].map(stage =>
      defaultSpectatorTab(stage as Parameters<typeof defaultSpectatorTab>[0]),
    )).toEqual(['table', 'table', 'table'])
  })

  it('preserves filters, team deep links and intentional anchors', () => {
    expect(legacySpectatorTarget({ tournamentId: 'abc', search: '?tab=catches&tour=2', hash: '#last' }))
      .toBe('/live/t/abc/feed?tour=2#last')
    expect(legacySpectatorTarget({ tournamentId: 'abc', section: 'schedule' }))
      .toBe('/live/t/abc/about#schedule')
    expect(legacySpectatorTarget({ tournamentId: 'abc', section: 'rules', hash: '#fees' }))
      .toBe('/live/t/abc/about#fees')
    expect(legacySpectatorTarget({ tournamentId: 'abc', entryId: 'team1', search: '?member=42' }))
      .toBe('/live/t/abc/team/team1?member=42')
  })

  it('redirects clutter aliases to results and unknown or missing targets safely', () => {
    expect(legacySpectatorTarget({ tournamentId: 'abc', section: 'now' })).toBe('/live/t/abc/table')
    expect(legacySpectatorTarget({ tournamentId: 'abc', section: 'review' })).toBe('/live/t/abc/table')
    expect(legacySpectatorTarget({ tournamentId: 'abc', search: '?tab=__proto__' })).toBe('/live/t/abc')
    expect(legacySpectatorTarget({ section: 'results' })).toBe('/tournament')
  })
})
