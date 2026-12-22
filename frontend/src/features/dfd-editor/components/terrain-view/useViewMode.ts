import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { ViewMode } from './TerrainExplorer'
import { addTypedKey, isSecretWord } from './secret-word'

/** Places where letters already mean something, such as fields, lists that jump to a letter, and dialogs. */
const TYPING_PLACES = [
  'input:not([type="checkbox"])',
  'textarea',
  'select',
  '[contenteditable="true"]',
  '[role="dialog"]',
  '[role="alertdialog"]',
  '[role="combobox"]',
  '[role="listbox"]',
  '[role="menu"]',
  '[data-edit-panel]',
].join(',')

/** A longer pause between two letters starts the word over. */
const MAX_PAUSE_MS = 2000

/** Whether the castle was last revealed or hidden, so it survives leaving the editor but not a reload. */
let castleChoice: boolean | null = null

/**
 * Which view of the diagram is open. The castle view is an easter egg: it is
 * offered only with `?castle=true` in the address, or after its name is typed in
 * 3D. Typing the name again hides it. In 2D, letters rename the selected element.
 */
export function useViewMode() {
  const [viewMode, setViewMode] = useState<ViewMode>('2d')
  const [searchParams] = useSearchParams()
  const [castleShown, setCastleShown] = useState(() => castleChoice ?? searchParams.get('castle') === 'true')
  const typed = useRef({ letters: '', at: 0 })

  useEffect(() => {
    if (castleShown || castleChoice) castleChoice = castleShown
  }, [castleShown])

  useEffect(() => {
    if (viewMode === '2d') return
    typed.current.letters = ''

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat || event.key.length !== 1) return
      const inTypingPlace = event.target instanceof Element && event.target.closest(TYPING_PLACES)
      const paused = event.timeStamp - typed.current.at > MAX_PAUSE_MS
      const letters = inTypingPlace ? '' : addTypedKey(paused ? '' : typed.current.letters, event.key)
      typed.current = { letters, at: event.timeStamp }
      if (!isSecretWord(letters)) return
      typed.current.letters = ''
      setCastleShown(!castleShown)
      if (viewMode === 'castle') setViewMode('3d')
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [viewMode, castleShown])

  return { viewMode, setViewMode, castleShown }
}
