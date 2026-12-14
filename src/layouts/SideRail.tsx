import { Button, Stack, Text, UnstyledButton } from '@mantine/core'
import { IconLogout } from '@tabler/icons-react'
import { NavLink as RouterNavLink, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../features/auth/AuthProvider'
import { useShowLiveNav } from '../features/tournament/hooks'
import { getNavItems, isNavActive } from './navItems'

export function SideRail() {
    const { pathname } = useLocation()
    const navigate = useNavigate()
    const { role, user, signOut } = useAuth()
    const live = useShowLiveNav()
    const items = getNavItems(role, { live })

    return (
        <Stack gap={4} p="sm" component="nav" h="100%" justify="space-between">
            <Stack gap={4}>
                {items.map(({ to, label, icon: Icon, accent, pulse }) => {
                    const active = isNavActive(pathname, to)
                    const marked = Boolean(accent)
                    const pulsing = Boolean(pulse)
                    return (
                        <UnstyledButton
                            key={to}
                            component={RouterNavLink}
                            to={to}
                            end={to === '/'}
                            className={pulsing ? 'pc-nav-live' : undefined}
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 10,
                                padding: '10px 12px',
                                borderRadius: 'var(--pc-radius)',
                                background: pulsing
                                    ? active
                                        ? 'color-mix(in srgb, var(--pc-live) 14%, transparent)'
                                        : 'transparent'
                                    : marked
                                      ? 'var(--pc-signal)'
                                      : active
                                        ? 'color-mix(in srgb, var(--pc-signal) 14%, transparent)'
                                        : 'transparent',
                                color: pulsing ? 'var(--pc-live)' : marked ? '#fff' : active ? 'var(--pc-signal)' : 'var(--pc-muted)',
                                textDecoration: 'none',
                                borderLeft: pulsing
                                    ? '2px solid var(--pc-live)'
                                    : marked || active
                                      ? '2px solid var(--pc-signal)'
                                      : '2px solid transparent',
                            }}
                        >
                            <Icon size={20} stroke={active || marked || pulsing ? 2 : 1.75} />
                            <Text size="sm" fw={active || marked || pulsing ? 700 : 500} className="pc-display">
                                {label}
                            </Text>
                        </UnstyledButton>
                    )
                })}
            </Stack>

            {user && (
                <Button
                    variant="light"
                    color="red"
                    justify="flex-start"
                    leftSection={<IconLogout size={18} />}
                    onClick={async () => {
                        await signOut()
                        navigate('/login')
                    }}
                >
                    Выйти
                </Button>
            )}
        </Stack>
    )
}
