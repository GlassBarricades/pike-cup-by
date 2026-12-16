import { IconDeviceGamepad2, IconHome, IconTrophy, IconUserCircle, IconUsersGroup, type Icon } from '@tabler/icons-react'
import type { AppRole } from '../features/auth/types'

export type NavItem = {
    to: string
    label: string
    icon: Icon
    /** Пункт, который судья должен заметить сразу после входа. */
    accent?: boolean
}

export function getNavItems(role?: AppRole | null, signedIn = Boolean(role)): NavItem[] {
    const items: NavItem[] = [
        { to: '/', label: 'Главная', icon: IconHome },
        { to: '/tournament', label: 'Турниры', icon: IconTrophy },
        { to: '/people', label: 'Участники', icon: IconUsersGroup },
    ]
    if (signedIn) items.push({ to: '/profile', label: 'Профиль', icon: IconUserCircle })
    if (role === 'judge') {
        return [{ to: '/staff/console', label: 'Пульт', icon: IconDeviceGamepad2, accent: true }, ...items]
    }
    return items
}

// Profile is already reachable from the mobile header.
export function getMobileNavItems(role?: AppRole | null): NavItem[] {
    const items = getNavItems(role, false)
    if (role !== 'judge') return items
    const [console, home, tournaments, people] = items
    return [home, tournaments, console, people]
}

export function isNavActive(pathname: string, to: string) {
    const matches = (base: string) => pathname === base || pathname.startsWith(base + '/')
    if (to === '/') return pathname === '/'
    const directory = ['/people', '/athletes', '/teams', '/live/athletes', '/live/teams'].some(matches)
    if (to === '/people') return directory
    if (to === '/tournament') {
        return !directory && ['/tournament', '/leagues', '/festivals', '/results', '/live', '/v2'].some(matches)
    }
    return matches(to)
}
