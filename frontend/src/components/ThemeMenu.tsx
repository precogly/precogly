import { useTranslation } from 'react-i18next'
import i18n from '@/i18n'
import { Monitor, Moon, Sun } from 'lucide-react'
import { useTheme } from 'next-themes'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

const themeOptions = [
  { value: 'light', get label() { return i18n.t('common:themeOptions.light') }, icon: Sun },
  { value: 'dark', get label() { return i18n.t('common:themeOptions.dark') }, icon: Moon },
  { value: 'system', get label() { return i18n.t('common:themeOptions.system') }, icon: Monitor },
]

export function ThemeMenu() {
  const { t } = useTranslation()
  const { theme, setTheme } = useTheme()
  const activeTheme = themeOptions.find(({ value }) => value === theme) ?? themeOptions[2]
  const Icon = activeTheme.icon

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={t('themeMenu.appearance')} title={t('themeMenu.appearance')}>
          <Icon aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" aria-label={t('themeMenu.appearance')}>
        <DropdownMenuRadioGroup value={activeTheme.value} onValueChange={setTheme}>
          {themeOptions.map(({ value, label, icon: OptionIcon }) => (
            <DropdownMenuRadioItem key={value} value={value}>
              <OptionIcon aria-hidden="true" />
              {label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
