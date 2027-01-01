import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { VerificationBadge } from '@/components/shared/StatusBadges'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ListState } from '@/features/organization/components/ListState'
import { TextField } from '@/features/organization/components/TextField'
import { RequirementStatusBadge } from '../requirements/RequirementStatusBadge'
import {
  controlKey,
  searchRows,
  toggleRequirement,
  type PickerControl,
} from './test-picker'
import type { PickedTests, useTestPicker } from './use-test-picker'

export function TestPicker({
  picker,
  picked,
  onChange,
}: {
  picker: ReturnType<typeof useTestPicker>
  picked: PickedTests
  onChange: (picked: PickedTests) => void
}) {
  const { t } = useTranslation('verifications')
  const [search, setSearch] = useState('')
  const [notVerifiedOnly, setNotVerifiedOnly] = useState(false)
  const [opened, setOpened] = useState(new Set<string>())
  const rows = searchRows(picker.rows, search, notVerifiedOnly)
  const loose = picker.loose.filter(
    (control) =>
      (!notVerifiedOnly || control.verification !== 'verified') &&
      control.label.toLowerCase().includes(search.trim().toLowerCase())
  )
  const severalItems = new Set(picker.rows.map((row) => row.itemId)).size > 1
  const tick = (ticked: Set<string>) => onChange({ ...picked, ticked })

  const toggleOpen = (key: string, open = !opened.has(key)) => {
    const next = new Set(opened)
    if (open) next.add(key)
    else next.delete(key)
    setOpened(next)
  }

  const controlLine = (control: PickerControl) => {
    const key = controlKey(control.id)
    return (
      <Label key={key} className="flex flex-wrap items-center gap-2 font-normal">
        <Checkbox
          disabled={!control.testable}
          checked={picked.ticked.has(key)}
          onCheckedChange={() => {
            const next = new Set(picked.ticked)
            if (!next.delete(key)) next.add(key)
            tick(next)
          }}
        />
        <span>{control.label}</span>
        <VerificationBadge verification={control.verification} />
        {!control.testable && (
          <span className="text-muted-foreground">{t('testPicker.testedOn', { itemName: control.itemName })}</span>
        )}
      </Label>
    )
  }

  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-medium">{t('testPicker.whatToTest')}</legend>
      <div className="flex flex-wrap items-center gap-3">
        <Input
          aria-label={t('testPicker.findARequirementOrControl')}
          placeholder={t('testPicker.findARequirementOrControl')}
          className="max-w-xs"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <Label className="flex items-center gap-2 font-normal">
          <Checkbox
            checked={notVerifiedOnly}
            onCheckedChange={(checked) => setNotVerifiedOnly(checked === true)}
          />
          {t('testPicker.notVerifiedOnly')}
        </Label>
      </div>
      <div className="max-h-72 space-y-2 overflow-y-auto rounded-md border p-2 text-sm">
        {picker.isLoading && <ListState error={picker.error} />}
        {rows.map((row) => {
          const isOpen = opened.has(row.key)
          const Chevron = isOpen ? ChevronDown : ChevronRight
          return (
            <div key={row.key}>
              <div className="flex items-start gap-2">
                <button
                  type="button"
                  aria-label={
                    isOpen
                      ? t('testPicker.hideControlsOf', { label: row.label })
                      : t('testPicker.showControlsOf', { label: row.label })
                  }
                  aria-expanded={isOpen}
                  onClick={() => toggleOpen(row.key)}
                >
                  <Chevron className="h-4 w-4" />
                </button>
                <Label className="flex flex-1 flex-wrap items-center gap-2 font-normal">
                  <Checkbox
                    checked={picked.ticked.has(row.key)}
                    onCheckedChange={(checked) => {
                      if (checked === true) toggleOpen(row.key, true)
                      tick(toggleRequirement(picked.ticked, row))
                    }}
                  />
                  <span>{row.label}</span>
                  {severalItems && <span className="text-muted-foreground">{row.itemName}</span>}
                  <RequirementStatusBadge status={row.status} />
                </Label>
              </div>
              {isOpen && <div className="mt-1 ml-12 space-y-1">{row.controls.map(controlLine)}</div>}
            </div>
          )
        })}
        {loose.length > 0 && (
          <div className="space-y-1">
            <p className="font-medium">{t('testPicker.controlsWithNoRequirement', { count: loose.length })}</p>
            <div className="ml-6 space-y-1">{loose.map(controlLine)}</div>
          </div>
        )}
      </div>
      <TextField
        label={t('testPicker.exploratoryTestOptional')}
        placeholder={t('testPicker.sayWhatToExplore')}
        maxLength={255}
        value={picked.exploratory}
        onChange={(event) => onChange({ ...picked, exploratory: event.target.value })}
      />
    </fieldset>
  )
}
