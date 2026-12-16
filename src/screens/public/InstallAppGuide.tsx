import { Box, Button, Checkbox, FocusTrap, Modal, Stack, Text } from '@mantine/core'
import { useLocalStorage, useMediaQuery } from '@mantine/hooks'
import {
  IconDeviceMobilePlus,
  IconDotsCircleHorizontal,
  IconDotsVertical,
  IconDownload,
  IconPlus,
  IconShare2,
  IconSquarePlus,
} from '@tabler/icons-react'
import { useState } from 'react'

const INSTALL_GUIDE_DISMISSED_KEY = 'install-guide-dismissed'

const androidInstallSteps = [
  { label: 'Откройте меню рядом с адресной строкой', Icon: IconDotsVertical },
  {
    label: 'Выберите «Установить или создать ярлык» или «Добавить на главный экран»',
    Icon: IconDeviceMobilePlus,
  },
  { label: 'Нажмите «Установить»', Icon: IconDownload },
]

const iosInstallSteps = [
  { label: 'Поделиться', Icon: IconShare2 },
  { label: 'Ещё', Icon: IconDotsCircleHorizontal },
  { label: 'Добавить на экран «Домой»', Icon: IconSquarePlus },
  { label: 'Добавить', Icon: IconPlus },
]

export function InstallAppGuide() {
  const [opened, setOpened] = useState(false)
  const [dismissed, setDismissed] = useLocalStorage({
    key: INSTALL_GUIDE_DISMISSED_KEY,
    defaultValue: false,
    getInitialValueInEffect: false,
  })
  const { userAgent, standalone } = navigator as Navigator & { standalone?: boolean }
  const isAndroid = /Android/i.test(userAgent)
  const isIOS = /iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/i.test(userAgent) && navigator.maxTouchPoints > 1)
  const isStandalone = useMediaQuery('(display-mode: standalone)', false, {
    getInitialValueInEffect: false,
  })

  if ((!isAndroid && !isIOS) || isStandalone || standalone || (dismissed && !opened)) return null

  const close = () => setOpened(false)
  const optOut = (
    <Checkbox
      label="Больше не показывать"
      checked={dismissed}
      onChange={(event) => setDismissed(event.currentTarget.checked)}
      styles={{ label: { cursor: 'pointer', lineHeight: 1.4 }, input: { cursor: 'pointer' } }}
    />
  )

  return (
    <>
      <Stack
        component="aside"
        aria-label="Установка на телефон"
        gap="xs"
        p="sm"
        style={{ border: '1px solid var(--pc-line)', borderRadius: 'var(--pc-radius)', background: 'var(--pc-panel)' }}
      >
        <Text size="sm" fw={700}>Рыбспорт РБ на телефоне</Text>
        <Text size="sm">
          {isIOS
            ? 'В Safari нажмите «Поделиться» → «Добавить на экран Домой».'
            : 'В меню браузера выберите «Добавить на главный экран» → «Установить».'}
        </Text>
        <Button
          variant="default"
          mih={44}
          h="auto"
          py="xs"
          styles={{ label: { whiteSpace: 'normal', lineHeight: 1.3, height: 'auto' } }}
          aria-haspopup="dialog"
          onClick={() => setOpened(true)}
        >
          Как установить
        </Button>
        {optOut}
      </Stack>
      <Modal
        opened={opened}
        onClose={close}
        title="Добавьте «Рыбспорт РБ» на экран телефона"
        centered
        closeButtonProps={{ 'aria-label': 'Закрыть' }}
        styles={{
          title: { fontWeight: 700, lineHeight: 1.25 },
          header: { paddingBottom: 'var(--mantine-spacing-xs)' },
        }}
      >
        <FocusTrap.InitialFocus />
        <Stack gap="md">
          <Text>Если ссылка открылась в мессенджере, откройте сайт в {isIOS ? 'Safari' : 'Chrome'}.</Text>
          <Stack component="ol" role="list" gap="xs" m={0} p={0} style={{ listStyle: 'none' }}>
            {(isAndroid ? androidInstallSteps : iosInstallSteps).map(({ label, Icon }, index) => (
              <Box
                component="li"
                key={label}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '2ch 18px minmax(0, 1fr)',
                  gap: 'var(--mantine-spacing-xs)',
                  alignItems: 'start',
                  lineHeight: 1.45,
                }}
              >
                <span aria-hidden="true">{index + 1}.</span>
                <Box
                  component="span"
                  aria-hidden="true"
                  style={{ display: 'grid', placeItems: 'center', height: '1.45em' }}
                >
                  <Icon size={18} />
                </Box>
                <span>{label}</span>
              </Box>
            ))}
          </Stack>
          {isIOS && (
            <Text size="sm">
              Если есть переключатель «Открывать как веб-приложение», включите его перед добавлением.
            </Text>
          )}
          {optOut}
          <Button color="signal" size="md" onClick={close}>
            Понятно
          </Button>
        </Stack>
      </Modal>
    </>
  )
}
