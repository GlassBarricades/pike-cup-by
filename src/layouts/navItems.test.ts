import { describe, expect, it } from 'vitest'
import { getMobileNavItems, getNavItems, isNavActive } from './navItems'

describe('public navigation', () => {
    it('does not advertise a login wall as a section for guests', () => {
        expect(getNavItems(null).map(item => item.label)).toEqual(['Главная', 'Турниры', 'Участники'])
        expect(getNavItems('participant').map(item => item.to)).toContain('/profile')
        expect(getNavItems('judge')[0].to).toBe('/staff/console')
    })

    it('keeps three mobile tabs for each public role and a single shortcut for judges', () => {
        for (const role of [null, 'participant', 'organizer', 'admin'] as const) {
            expect(getMobileNavItems(role).map(item => item.to)).toEqual(['/', '/tournament', '/people'])
        }
        expect(getMobileNavItems('judge').map(item => item.to)).toEqual(['/staff/console', '/', '/tournament', '/people'])
    })

    it('marks exactly one destination for event, directory and legacy links', () => {
        const active = (path: string) => getNavItems(null).filter(item => isNavActive(path, item.to)).map(item => item.to)
        expect(active('/')).toEqual(['/'])
        for (const path of ['/tournament', '/leagues/first', '/festivals', '/results/9', '/live/t/9/table', '/live/t/9/team/3']) {
            expect(active(path)).toEqual(['/tournament'])
        }
        for (const path of ['/people', '/teams/3', '/athletes/4', '/live/athletes/4', '/live/teams/3']) {
            expect(active(path)).toEqual(['/people'])
        }
    })
})
