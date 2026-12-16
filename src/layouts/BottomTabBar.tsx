import { Box, Text, UnstyledButton } from '@mantine/core'
import { Link, useLocation } from 'react-router-dom'
import { getMobileNavItems, isNavActive } from './navItems'

export function BottomTabBar() {
    const { pathname } = useLocation()
    const items = getMobileNavItems()

    return (
        <Box
            component="nav" aria-label="Основная навигация"
            style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                height: '100%',
                borderTop: '1px solid var(--pc-line)',
                backgroundColor: 'var(--pc-panel)',
                paddingBottom: 'env(safe-area-inset-bottom)',
            }}
        >
            {items.map(({ to, label, icon: Icon }) => {
                const active = isNavActive(pathname, to)
                return (
                    <UnstyledButton
                        key={to}
                        component={Link}
                        to={to}
                        aria-current={active ? 'page' : undefined}
                        style={{
                            position: 'relative',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 4,
                            minHeight: 56,
                            minWidth: 0,
                            paddingInline: 2,
                            textAlign: 'center',
                            color: active ? 'var(--pc-text)' : 'var(--pc-muted)',
                            backgroundColor: 'var(--pc-panel)',
                            textDecoration: 'none',
                        }}
                    >
                        {active && <Box component="span" aria-hidden="true" style={{
                            position: 'absolute', top: 0, left: '50%', transform: 'translateX(-50%)',
                            width: 30, height: 3, borderRadius: '0 0 2px 2px', backgroundColor: 'var(--pc-signal)',
                        }} />}
                        <Icon aria-hidden="true" size={22} stroke={active ? 2.15 : 1.75} />
                        <Text size="xs" fw={active ? 700 : 500} className="pc-display" style={{ fontSize: 13, lineHeight: 1.15 }}>
                            {label}
                        </Text>
                    </UnstyledButton>
                )
            })}
        </Box>
    )
}
