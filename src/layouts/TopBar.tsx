import { Avatar, Button, Group, Text } from '@mantine/core'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../features/auth/AuthProvider'
import { canManageRoles, isStaff } from '../features/auth/permissions'
import { BrandMark, ThemeToggle } from '../ui'

export function TopBar() {
    const { user, profile, role, loading } = useAuth()
    const location = useLocation()
    const showJudge = role === 'judge'
    const showStaff = isStaff(role) && !showJudge
    const showAdmin = canManageRoles(role)

    return (
        <Group
            h={52}
            px={{ base: "xs", sm: "md" }}
            justify="space-between"
            wrap="nowrap"
            style={{
                borderBottom: '1px solid var(--pc-line)',
                background: 'var(--pc-bg)',
            }}
        >
            <Group gap="sm" wrap="nowrap" style={{ minWidth: 0 }}>
                <BrandMark size="sm" />
                <Text size="xs" c="dimmed" visibleFrom="md">
                    Лиги и фестивали
                </Text>
            </Group>

            <Group gap={4} wrap="nowrap">
                {!loading && showJudge && (
                    <Button component={Link} to="/staff/console" variant="filled" color="signal" size="sm" px="xs">
                        Пульт
                    </Button>
                )}
                {!loading && showStaff && (
                    <Button component={Link} to="/staff" variant="default" size="sm" px="xs">
                        Штаб
                    </Button>
                )}
                {!loading && showAdmin && (
                    <Button component={Link} to="/admin" variant="default" size="sm" px="xs">
                        Админка
                    </Button>
                )}
                <ThemeToggle />
                {!loading &&
                    (user ? (
                        <Avatar component={Link} to="/profile" radius="xl" size="sm" color="signal" aria-label="Профиль">
                            {(profile?.full_name ?? user.email ?? '?').slice(0, 1).toUpperCase()}
                        </Avatar>
                    ) : (
                        <Button component={Link} to="/login" state={{ from: location }} variant="light" color="signal" size="compact-sm">
                            Войти
                        </Button>
                    ))}
            </Group>
        </Group>
    )
}
