import { Box, Text, UnstyledButton } from '@mantine/core'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../features/auth/AuthProvider'
import { getMobileNavItems, isNavActive } from './navItems'

export function BottomTabBar() {
    const { pathname } = useLocation()
    const { role } = useAuth()
    const items = getMobileNavItems(role)

    return (
        <Box
            component="nav" aria-label="Основная навигация"
            style={{
                display: 'grid',
                gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))`,
                height: '100%',
                borderTop: '1px solid var(--pc-line)',
                background: 'var(--pc-panel)',
                paddingBottom: 'env(safe-area-inset-bottom)',
            }}
        >
            {items.map(({ to, label, icon: Icon, accent }) => {
                const active = isNavActive(pathname, to)
                const marked = Boolean(accent)
                return (
                    <UnstyledButton
                        key={to}
                        component={Link}
                        to={to}
                        aria-current={active ? 'page' : undefined}
                        style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 2,
                            minHeight: 56,
                            minWidth: 0,
                            paddingInline: 2,
                            textAlign: 'center',
                            color: marked ? '#fff' : active ? 'var(--pc-text)' : 'var(--pc-muted)',
                            background: marked
                                ? 'var(--pc-signal)'
                                : active ? 'color-mix(in srgb, var(--pc-signal) 12%, transparent)' : 'transparent',
                            borderTop: active ? '2px solid var(--pc-signal)' : '2px solid transparent',
                            textDecoration: 'none',
                        }}
                    >
                        <Icon size={22} stroke={active || marked ? 2 : 1.75} />
                        <Text size="xs" fw={active || marked ? 700 : 500} className="pc-display" style={{ fontSize: items.length > 3 ? 11 : 13, lineHeight: 1.15, overflowWrap: 'anywhere' }}>
                            {label}
                        </Text>
                    </UnstyledButton>
                )
            })}
        </Box>
    )
}
