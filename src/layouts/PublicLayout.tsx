import { AppShell, useMantineTheme } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { Outlet } from 'react-router-dom'
import { useAuth } from '../features/auth/AuthProvider'
import { BottomTabBar } from './BottomTabBar'
import { JudgeShortcut } from './JudgeShortcut'
import { SideRail } from './SideRail'
import { TopBar } from './TopBar'

export function PublicLayout() {
  const theme = useMantineTheme()
  const { role } = useAuth()
  const isDesktop = useMediaQuery(`(min-width: ${theme.breakpoints.md})`)

  return (
    <AppShell
      header={{ height: 52 }}
      navbar={{
        width: 200,
        breakpoint: 'md',
        collapsed: { mobile: true },
      }}
      footer={{ height: 64, collapsed: Boolean(isDesktop) }}
      padding={0}
      styles={{
        main: {
          minHeight: '100dvh',
          background: 'var(--pc-bg)',
          paddingBottom: isDesktop
            ? role === 'judge' ? 76 : undefined
            : `calc(var(--app-shell-footer-offset, 0px) + env(safe-area-inset-bottom) + ${role === 'judge' ? 76 : 0}px)`,
        },
        header: {
          background: 'var(--pc-bg)',
          borderBottom: 'none',
        },
        navbar: {
          background: 'var(--pc-bg)',
          borderRight: '1px solid var(--pc-line)',
        },
        footer: {
          height: 'calc(var(--app-shell-footer-height, 64px) + env(safe-area-inset-bottom))',
          background: 'transparent',
          borderTop: 'none',
          padding: 0,
        },
      }}
    >
      <AppShell.Header>
        <TopBar />
      </AppShell.Header>

      <AppShell.Navbar visibleFrom="md">
        <SideRail />
      </AppShell.Navbar>

      <AppShell.Main>
        <Outlet />
      </AppShell.Main>

      {role === 'judge' && <JudgeShortcut aboveTabs={!isDesktop} />}

      <AppShell.Footer hiddenFrom="md">
        <BottomTabBar />
      </AppShell.Footer>
    </AppShell>
  )
}
