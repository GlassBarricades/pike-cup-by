import { Box, Text, UnstyledButton } from '@mantine/core'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../features/auth/AuthProvider'
import { getMobileNavItems, isNavActive } from './navItems'

export function BottomTabBar() {
    const { pathname } = useLocation()
    const { role } = useAuth()
    const items = getMobileNavItems(role)
    const judgeMode = role === 'judge'

    return (
        <Box
            component="nav" aria-label="Основная навигация"
            style={{
                display: 'grid',
                // Equal space on either side keeps the judge action at the screen midpoint.
                gridTemplateColumns: judgeMode
                    ? 'repeat(2, minmax(0, 1fr)) minmax(60px, 0.9fr) minmax(0, 2fr)'
                    : 'repeat(3, minmax(0, 1fr))',
                height: '100%',
                borderTop: '1px solid var(--pc-line)',
                backgroundColor: 'var(--pc-panel)',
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
                            position: 'relative',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 4,
                            minHeight: 56,
                            minWidth: 0,
                            // Only one destination occupies the right half: its tap area still
                            // matches either regular tab on the left.
                            width: judgeMode && to === '/people' ? '50%' : '100%',
                            justifySelf: 'center',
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
                        {marked ? (
                            <>
                                <Box aria-hidden="true" h={22} />
                                <Box component="span" data-raised-console="" aria-hidden="true" style={{
                                    position: 'absolute', top: -13, left: '50%', transform: 'translateX(-50%)',
                                    width: 48, height: 48, boxSizing: 'border-box', borderRadius: '50%',
                                    display: 'grid', placeItems: 'center',
                                    backgroundColor: 'var(--pc-signal)',
                                    color: '#18100c',
                                    border: '3px solid var(--pc-panel)',
                                }}>
                                    <Icon size={24} stroke={2.15} />
                                </Box>
                            </>
                        ) : <Icon aria-hidden="true" size={22} stroke={active ? 2.15 : 1.75} />}
                        <Text size="xs" fw={active || marked ? 700 : 500} className="pc-display" style={{ fontSize: judgeMode ? 'clamp(10px, 2.8vw, 11px)' : 13, letterSpacing: judgeMode ? 0 : undefined, lineHeight: 1.15 }}>
                            {label}
                        </Text>
                    </UnstyledButton>
                )
            })}
        </Box>
    )
}
