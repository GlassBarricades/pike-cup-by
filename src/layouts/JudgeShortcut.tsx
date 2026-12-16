import { UnstyledButton } from '@mantine/core'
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
      <svg width="23" height="24" viewBox="0 0 22 24" fill="none" stroke="currentColor"
        strokeWidth={1.85} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"
        data-fish-on-hook=""
      >
        <path d="M18 2v4.7c0 3.3-5.2 3.8-5.2.5" />
        <path d="M12.8 7.2c-4-.8-8.1 3.3-7.5 8.3l-3.6 2.4 3.4.2.8 3.1 2.3-3.6c5.1.3 8.9-5 4.6-10.4Z" />
        <circle cx="11.6" cy="10.45" r=".7" fill="currentColor" stroke="none" />
      </svg>
      <span style={{ fontSize: 11, fontWeight: 700, lineHeight: 1 }}>Пульт</span>
    </UnstyledButton>
  )
}
