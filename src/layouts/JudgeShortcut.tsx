import { UnstyledButton } from '@mantine/core'
import { IconScaleOutline } from '@tabler/icons-react'
import { Link } from 'react-router-dom'

export function JudgeShortcut({ aboveTabs = false }: { aboveTabs?: boolean }) {
  return (
    <UnstyledButton
      component={Link}
      to="/staff/console"
      aria-label="Открыть пульт судьи"
      title="Пульт судьи"
      className="pc-judge-shortcut"
      style={{
        position: 'fixed',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 2,
        width: 60,
        height: 60,
        borderRadius: '50%',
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
      <IconScaleOutline size={23} stroke={2} aria-hidden="true" />
      <span style={{ fontSize: 11, fontWeight: 700, lineHeight: 1 }}>Пульт</span>
    </UnstyledButton>
  )
}
