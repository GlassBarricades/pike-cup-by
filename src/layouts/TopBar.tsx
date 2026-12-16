import { ActionIcon, Avatar, Button, Group, Menu, Text } from '@mantine/core'
import { IconChevronDown, IconClipboardList, IconDeviceGamepad2, IconSettings, IconUserCircle } from '@tabler/icons-react'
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
    const initial = (profile?.full_name ?? user?.email ?? '?').slice(0, 1).toUpperCase()

    return (
        <Group
            h={52}
            px={{ base: 'xs', sm: 'md' }}
            gap="xs"
            justify="space-between"
            wrap="nowrap"
            style={{
                borderBottom: '1px solid var(--pc-line)',
                background: 'var(--pc-bg)',
            }}
        >
            <Group gap="sm" wrap="nowrap" style={{ minWidth: 0, whiteSpace: 'nowrap' }}>
                <BrandMark size="sm" />
                <Text size="xs" c="dimmed" visibleFrom="md">
                    Лиги и фестивали
                </Text>
            </Group>

            <Group gap={4} wrap="nowrap" style={{ flexShrink: 0 }}>
                {!loading && showJudge && (
                    <Button
                        component={Link}
                        to="/staff/console"
                        variant="filled"
                        color="signal"
                        size="compact-sm"
                        leftSection={<IconDeviceGamepad2 size={16} />}
                        visibleFrom="md"
                    >
                        Пульт
                    </Button>
                )}
                {!loading && showStaff && (
                    <Button
                        component={Link}
                        to="/staff"
                        variant="subtle"
                        color="gray"
                        size="compact-sm"
                        leftSection={<IconClipboardList size={16} />}
                        visibleFrom="md"
                    >
                        Штаб
                    </Button>
                )}
                {!loading && showAdmin && (
                    <Button component={Link} to="/admin" variant="subtle" color="gray" size="compact-sm" leftSection={<IconSettings size={16} />} visibleFrom="md">
                        Админ
                    </Button>
                )}
                <ThemeToggle />
                {!loading &&
                    (user ? (
                        <>
                            <ActionIcon component={Link} to="/profile" variant="subtle" color="gray" size={44} radius="xl" aria-label="Профиль" visibleFrom={showStaff ? 'md' : undefined}>
                                <Avatar radius="xl" size="sm" color="signal" aria-hidden="true">{initial}</Avatar>
                            </ActionIcon>
                            {showStaff && (
                                <Menu position="bottom-end" offset={6} width={208} withinPortal>
                                    <Menu.Target>
                                        <Button
                                            hiddenFrom="md"
                                            variant="subtle"
                                            color="gray"
                                            h={44}
                                            px={5}
                                            aria-label="Меню профиля"
                                            rightSection={<IconChevronDown size={14} />}
                                        >
                                            <Avatar radius="xl" size="sm" color="signal" aria-hidden="true">{initial}</Avatar>
                                        </Button>
                                    </Menu.Target>
                                    <Menu.Dropdown>
                                        <Menu.Item component={Link} to="/profile" leftSection={<IconUserCircle size={18} />}>Профиль</Menu.Item>
                                        <Menu.Item component={Link} to="/staff" leftSection={<IconClipboardList size={18} />}>Пульт штаба</Menu.Item>
                                        {showAdmin && (
                                            <Menu.Item component={Link} to="/admin" leftSection={<IconSettings size={18} />}>Пульт админа</Menu.Item>
                                        )}
                                    </Menu.Dropdown>
                                </Menu>
                            )}
                        </>
                    ) : (
                        <Button component={Link} to="/login" state={{ from: location }} variant="light" color="signal" size="compact-sm">
                            Войти
                        </Button>
                    ))}
            </Group>
        </Group>
    )
}
