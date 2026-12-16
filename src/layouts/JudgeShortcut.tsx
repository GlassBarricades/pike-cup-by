import { ActionIcon } from '@mantine/core'
import { IconDeviceGamepad2 } from '@tabler/icons-react'
import { Link } from 'react-router-dom'

export function JudgeShortcut({ aboveTabs = false }: { aboveTabs?: boolean }) {
  return (
    <ActionIcon
      component={Link}
      to="/staff/console"
      aria-label="Открыть пульт судьи"
      title="Пульт судьи"
      size={48}
      radius="xl"
      className="pc-judge-shortcut"
      style={{
        position: 'fixed',
        right: 'max(16px, calc(env(safe-area-inset-right) + 8px))',
        bottom: aboveTabs
          ? 'calc(76px + env(safe-area-inset-bottom))'
          : 'calc(12px + env(safe-area-inset-bottom))',
        zIndex: 101,
        backgroundColor: 'var(--pc-signal)',
        color: '#18100c',
        border: '2px solid var(--pc-panel)',
        boxShadow: '0 4px 14px rgb(0 0 0 / 28%)',
      }}
    >
      <IconDeviceGamepad2 size={24} stroke={2.2} aria-hidden="true" />
    </ActionIcon>
  )
}
