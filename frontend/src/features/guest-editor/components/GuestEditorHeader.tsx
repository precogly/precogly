import { ThemeMenu } from '@/components/ThemeMenu'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { useNavigate, useLocation } from 'react-router-dom'
import { Download, FileText, FolderOpen, Pencil, ArrowLeft, Save, ChevronDown, ShieldAlert, Undo2, Redo2, HelpCircle, ImageDown, PanelLeft, MoreHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import type { DFDNotationStyle } from '@/features/dfd-editor/types/notation'
import { useGuestEditor } from '../context/GuestEditorContext'
import { buildGuestDocument, deserializeCycloneDxToGuest, type DeserializedFile } from '../lib/cyclonedx-guest'
import {
  supportsFileSystemAccess,
  pickFileToSave,
  pickFileToOpen,
  writeToHandle,
  downloadAsFallback,
  openFileViaInput,
} from '../lib/file-system-access'
import { exportGuestWordDoc } from '../lib/guestWordExport'
import { GuestSystemContextModal } from './GuestSystemContextModal'

function titleToFilename(title: string): string {
  return title.replace(/[^a-zA-Z0-9-_ ]/g, '').replace(/\s+/g, '-').toLowerCase() || 'diagram'
}

interface GuestEditorHeaderProps {
  title: string
  onTitleChange: (title: string) => void
  hasUnsavedChanges: boolean
  onMarkSaved: () => void
  onLoadFromFile: (loaded: DeserializedFile) => void
  /** Undefined when the file did not record a notation; the select then shows the default. */
  notationStyle?: DFDNotationStyle
  onNotationChange?: (notation: DFDNotationStyle) => void
  onCaptureImage: () => Promise<Uint8Array | null>
  onAnalyzeThreats: () => void
  onOpenExportDialog?: () => void
  onUndo?: () => void
  onRedo?: () => void
  canUndo?: boolean
  canRedo?: boolean
  showComponentPanel?: boolean
  onToggleComponentPanel?: () => void
  fileHandle: FileSystemFileHandle | null
  fileName: string | null
  onFileHandleChange: (handle: FileSystemFileHandle) => void
  onFileHandleClear: () => void
}

export function GuestEditorHeader({
  title,
  onTitleChange,
  hasUnsavedChanges,
  onMarkSaved,
  onLoadFromFile,
  notationStyle,
  onNotationChange,
  onCaptureImage,
  onAnalyzeThreats,
  onOpenExportDialog,
  onUndo,
  onRedo,
  canUndo = false,
  canRedo = false,
  showComponentPanel = false,
  onToggleComponentPanel,
  fileHandle,
  fileName,
  onFileHandleChange,
  onFileHandleClear,
}: GuestEditorHeaderProps) {
  const { t } = useTranslation(['guest-editor', 'common'])
  const navigate = useNavigate()
  const location = useLocation()
  const guestEditor = useGuestEditor()
  const isOnThreatsView = location.pathname === '/guest/threats'
  const [isEditingTitle, setIsEditingTitle] = useState(false)
  const [titleValue, setTitleValue] = useState('')
  const documentGeneration = useRef(0)
  const titleInputRef = useRef<HTMLInputElement>(null)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)

  // System context modal state
  const [showSystemContextModal, setShowSystemContextModal] = useState(false)

  // Save dialog state (fallback for browsers without File System Access API)
  const [showSaveDialog, setShowSaveDialog] = useState(false)
  const [saveFilename, setSaveFilename] = useState('')
  const filenameInputRef = useRef<HTMLInputElement>(null)

  // Keyboard shortcut help (? key)
  useEffect(() => {
    const handleShortcutHelp = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) return
      if (event.key === '?') {
        event.preventDefault()
        setShortcutsOpen(true)
      }
    }
    window.addEventListener('keydown', handleShortcutHelp)
    return () => window.removeEventListener('keydown', handleShortcutHelp)
  }, [])

  const handleTitleClick = useCallback(() => {
    setTitleValue(title)
    setIsEditingTitle(true)
    setTimeout(() => titleInputRef.current?.select(), 0)
  }, [title])

  const handleTitleSave = useCallback(() => {
    const trimmedTitle = titleValue.trim()
    if (trimmedTitle && trimmedTitle !== title) {
      onTitleChange(trimmedTitle)
    }
    setIsEditingTitle(false)
  }, [titleValue, title, onTitleChange])

  const handleTitleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter') {
        handleTitleSave()
      } else if (e.key === 'Escape') {
        setIsEditingTitle(false)
      }
    },
    [handleTitleSave]
  )

  // --- Build the CycloneDX document from the current state ---
  // The version rises when the content changed since the last save or open
  // (I4); `markSaved` records the written version and digest once the file
  // is on disk.
  const buildContent = useCallback(() => {
    if (!guestEditor) return null
    const result = buildGuestDocument({
      title,
      nodes: guestEditor.nodes,
      edges: guestEditor.edges,
      threats: guestEditor.getAllThreats(),
      countermeasures: guestEditor.getAllCountermeasures(),
      systemContext: guestEditor.getSystemContext(),
      notationStyle,
      documentState: guestEditor.documentState,
    })
    for (const warning of result.warnings) {
      toast.warning(warning)
    }
    return result
  }, [title, guestEditor, notationStyle])

  const recordSaved = useCallback(
    (result: { version: number; digest: string }) => {
      guestEditor?.markSaved(result.version, result.digest)
      onMarkSaved()
    },
    [guestEditor, onMarkSaved]
  )

  const saveDocument = useCallback(async (saveAs: boolean) => {
    const result = buildContent()
    if (!result) return

    if (!supportsFileSystemAccess()) {
      setSaveFilename(titleToFilename(title))
      setShowSaveDialog(true)
      setTimeout(() => filenameInputRef.current?.select(), 0)
      return
    }

    const generation = documentGeneration.current
    const isCurrentDocument = () => documentGeneration.current === generation
    let handle = saveAs ? null : fileHandle

    try {
      if (handle) {
        try {
          await writeToHandle(handle, result.json)
        } catch {
          if (!isCurrentDocument()) return
          // The handle may be stale. Prompt for a new destination.
          onFileHandleClear()
          handle = null
        }
      }

      const needsDestination = !handle
      if (!handle) {
        handle = await pickFileToSave(`${titleToFilename(title)}.cdx.json`)
        if (!isCurrentDocument()) return
        await writeToHandle(handle, result.json)
      }

      if (!isCurrentDocument()) return
      if (needsDestination && handle) onFileHandleChange(handle)
      recordSaved(result)
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      toast.error(t('guestEditorHeader.couldNotSaveTheDiagram'))
    }
  }, [buildContent, recordSaved, fileHandle, title, onFileHandleChange, onFileHandleClear, t])

  const handleSave = useCallback(() => saveDocument(false), [saveDocument])
  const handleSaveAs = useCallback(() => saveDocument(true), [saveDocument])

  // --- Fallback save dialog confirm ---
  const handleConfirmSave = useCallback(() => {
    const result = buildContent()
    if (!result) return
    const filename = saveFilename.trim() || titleToFilename(title)
    downloadAsFallback(filename, result.json)
    recordSaved(result)
    setShowSaveDialog(false)
  }, [saveFilename, title, buildContent, recordSaved])

  // --- Open handler ---
  const handleOpen = useCallback(async () => {
    try {
      let content: string
      let handle: FileSystemFileHandle | null = null

      if (supportsFileSystemAccess()) {
        const result = await pickFileToOpen()
        content = result.content
        handle = result.handle
      } else {
        content = await openFileViaInput()
      }

      const loaded = deserializeCycloneDxToGuest(content)
      // An in-flight save belongs to the document that was open when it started.
      documentGeneration.current += 1
      onLoadFromFile(loaded)

      if (handle) {
        onFileHandleChange(handle)
      } else {
        onFileHandleClear()
      }
    } catch (error) {
      // User cancelled or AbortError: ignore
      if (error instanceof DOMException && error.name === 'AbortError') return
      // Show error for invalid files
      if (error instanceof Error && error.message) {
        toast.error(error.message, { duration: Infinity })
      }
    }
  }, [onLoadFromFile, onFileHandleChange, onFileHandleClear])

  // --- Ctrl+S / Cmd+S keyboard shortcut ---
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault()
        handleSave()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [handleSave])

  const handleDownloadReport = useCallback(async () => {
    if (!guestEditor) return
    // onCaptureImage tries live canvas capture first, falls back to cached image
    const diagramImage = await onCaptureImage() ?? undefined
    await exportGuestWordDoc({
      title,
      nodes: guestEditor.nodes,
      edges: guestEditor.edges,
      threats: guestEditor.getAllThreats(),
      countermeasures: guestEditor.getAllCountermeasures(),
      diagramImage,
      systemContext: guestEditor.getSystemContext(),
    })
  }, [title, guestEditor, onCaptureImage])

  // Determine save button tooltip
  const saveTooltip = fileHandle && fileName
    ? t('guestEditorHeader.saveTo', { fileName })
    : t('guestEditorHeader.saveAsCycloneDxJson')

  return (
    <>
      <TooltipProvider delayDuration={300}>
        <div className="flex items-center gap-2 px-4 py-2 border-b bg-background min-h-[48px]">
          {/* Sidebar toggle */}
          {onToggleComponentPanel && (
            <>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    className={cn('gap-1', showComponentPanel && 'bg-muted')}
                    onClick={onToggleComponentPanel}
                  >
                    <PanelLeft className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">
                  {showComponentPanel
                    ? t('guestEditorHeader.hideComponentPanel')
                    : t('guestEditorHeader.showComponentPanel')}
                </TooltipContent>
              </Tooltip>
              <Separator orientation="vertical" className="h-6" />
            </>
          )}

          <button
            onClick={() => {
              if (!hasUnsavedChanges || window.confirm(t('guestEditorHeader.changesMayNotBeSaved'))) {
                navigate('/')
              }
            }}
            className="flex items-center gap-1.5 text-muted-foreground hover:text-foreground text-sm"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="text-xs bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full dark:bg-amber-950 dark:text-amber-300">{t('guestEditorHeader.guest')}</span>
          </button>
          <div className="mr-2 min-w-0 max-w-[240px] shrink">
            {isEditingTitle ? (
              <input
                ref={titleInputRef}
                type="text"
                value={titleValue}
                onChange={(e) => setTitleValue(e.target.value)}
                onBlur={handleTitleSave}
                onKeyDown={handleTitleKeyDown}
                className="font-semibold bg-transparent border-b-2 border-primary outline-none px-0 py-0 min-w-[200px]"
                autoFocus
              />
            ) : (
              <button
                onClick={handleTitleClick}
                title={title}
                // A button sizes to its content, and a flex item will not shrink below
                // its text, so without both min-w-0s the title overflows the 240px
                // column and runs under the controls beside it (#563).
                className="flex w-full min-w-0 items-center gap-2 group text-left"
              >
                <h1 className="min-w-0 font-semibold truncate">{title}</h1>
                <Pencil className="h-3 w-3 text-muted-foreground opacity-0 group-hover:opacity-100 touch:opacity-100 transition-opacity shrink-0" />
              </button>
            )}
            <p className="text-xs text-muted-foreground truncate">
              {fileName ? fileName : t('guestEditorHeader.diagram')}
            </p>
          </div>
          {hasUnsavedChanges && (
            <div className="flex items-center gap-1 text-xs text-muted-foreground">
              <div className="h-2 w-2 rounded-full bg-yellow-500" />
              <span>{t('guestEditorHeader.unsaved')}</span>
            </div>
          )}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="outline" size="sm" className="bg-teal-50 text-teal-700 border-teal-200 hover:bg-teal-100 dark:bg-teal-950 dark:text-teal-300 dark:border-teal-800 dark:hover:bg-teal-950" onClick={() => setShowSystemContextModal(true)}>
                <Pencil className="h-3.5 w-3.5 mr-1.5" />
                {t('guestEditorHeader.addEditContext')}
              </Button>
            </TooltipTrigger>
            <TooltipContent>{t('guestEditorHeader.defineSystemContextDataAssetsAnd')}</TooltipContent>
          </Tooltip>

          {/* Canvas tools (from toolbar) */}
          {(onUndo || onRedo) && (
            <div className="hidden xl:flex items-center gap-0.5">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onUndo} disabled={!canUndo} aria-label={t('guestEditorHeader.undo')}>
                    <Undo2 className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">{t('guestEditorHeader.undoCtrlCmdZ')}</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onRedo} disabled={!canRedo} aria-label={t('guestEditorHeader.redo')}>
                    <Redo2 className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">{t('guestEditorHeader.redoCtrlCmdShiftZ')}</TooltipContent>
              </Tooltip>
            </div>
          )}

          {onNotationChange && (
            <div className="hidden xl:block">
              <Select
                value={notationStyle ?? 'yourdon'}
                onValueChange={(value) => onNotationChange(value as DFDNotationStyle)}
              >
                <SelectTrigger className="h-8 w-[140px] text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="dfd3">{t('guestEditorHeader.dfd3')}</SelectItem>
                  <SelectItem value="yourdon">{t('guestEditorHeader.yourdon')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="hidden xl:block">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  aria-label={t('guestEditorHeader.keyboardShortcuts')}
                  onClick={() => setShortcutsOpen(true)}
                >
                  <HelpCircle className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">{t('guestEditorHeader.keyboardShortcutsHint')}</TooltipContent>
            </Tooltip>
          </div>

          {onOpenExportDialog && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="gap-2"
                  onClick={onOpenExportDialog}
                >
                  <ImageDown className="h-4 w-4" />
                  <span className="hidden xl:inline">{t('guestEditorHeader.exportImage')}</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">{t('guestEditorHeader.downloadDiagramAsPngOrSvg')}</TooltipContent>
            </Tooltip>
          )}

          {/* Overflow menu for narrow viewports */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="xl:hidden h-8 w-8" aria-label={t('guestEditorHeader.moreOptions')}>
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              {(onUndo || onRedo) && (
                <>
                  <DropdownMenuItem onClick={onUndo} disabled={!canUndo}>
                    <Undo2 className="h-4 w-4 mr-2" />
                    {t('guestEditorHeader.undo')}
                    <DropdownMenuShortcut>⌘Z</DropdownMenuShortcut>
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={onRedo} disabled={!canRedo}>
                    <Redo2 className="h-4 w-4 mr-2" />
                    {t('guestEditorHeader.redo')}
                    <DropdownMenuShortcut>⇧⌘Z</DropdownMenuShortcut>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              )}
              {onNotationChange && (
                <>
                  <DropdownMenuLabel className="text-xs text-muted-foreground">{t('guestEditorHeader.notation')}</DropdownMenuLabel>
                  <DropdownMenuRadioGroup value={notationStyle ?? 'yourdon'} onValueChange={(value) => onNotationChange(value as DFDNotationStyle)}>
                    <DropdownMenuRadioItem value="dfd3">{t('guestEditorHeader.dfd3')}</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="yourdon">{t('guestEditorHeader.yourdon')}</DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>
                  <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuItem onClick={() => setShortcutsOpen(true)}>
                <HelpCircle className="h-4 w-4 mr-2" />
                {t('guestEditorHeader.keyboardShortcuts')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Right-aligned items */}
          <div className="flex items-center gap-2 ml-auto shrink-0">
            <ThemeMenu />
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="sm" onClick={handleOpen}>
                  <FolderOpen className="h-4 w-4 mr-2" />
                  {t('guestEditorHeader.open')}
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t('guestEditorHeader.openACycloneDxJsonFile')}</TooltipContent>
            </Tooltip>

            {/* Save button with Save As dropdown */}
            <div className="flex items-center">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleSave}
                    className="rounded-r-none"
                  >
                    <Save className="h-4 w-4 mr-2" />
                    {t('common:save')}
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{saveTooltip}</TooltipContent>
              </Tooltip>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="rounded-l-none px-1.5"
                  >
                    <ChevronDown className="h-3.5 w-3.5" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={handleSave}>
                    <Save className="h-4 w-4 mr-2" />
                    {t('common:save')}
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={handleSaveAs}>
                    <Download className="h-4 w-4 mr-2" />
                    {t('guestEditorHeader.saveAs')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            {!isOnThreatsView && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="default" size="sm" onClick={onAnalyzeThreats}>
                    <ShieldAlert className="h-4 w-4 mr-2" />
                    {t('guestEditorHeader.analyzeThreats')}
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{t('guestEditorHeader.reviewAndManageThreatsBasedOn')}</TooltipContent>
              </Tooltip>
            )}

            {isOnThreatsView && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="default" size="sm" onClick={handleDownloadReport}>
                    <FileText className="h-4 w-4 mr-2" />
                    {t('guestEditorHeader.report')}
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{t('guestEditorHeader.downloadThreatModelReportAsWord')}</TooltipContent>
              </Tooltip>
            )}
          </div>
        </div>
      </TooltipProvider>

      {/* Keyboard Shortcuts Dialog */}
      <Dialog open={shortcutsOpen} onOpenChange={setShortcutsOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t('guestEditorHeader.keyboardShortcuts')}</DialogTitle>
            <DialogDescription>{t('guestEditorHeader.shortcutsAreActiveWhenTheCanvas')}</DialogDescription>
          </DialogHeader>
          <div className="divide-y rounded-md border">
            {[
              [t('guestEditorHeader.ctrlCmdS'), t('guestEditorHeader.saveTheDiagram')],
              [t('guestEditorHeader.ctrlCmdZ'), t('guestEditorHeader.undoTheLastChange')],
              [t('guestEditorHeader.ctrlCmdShiftZOrCtrl'), t('guestEditorHeader.redoTheLastUndoneChange')],
              [t('guestEditorHeader.ctrlCmdA'), t('guestEditorHeader.selectAllNodesAndEdges')],
              [t('guestEditorHeader.ctrlCmdC'), t('guestEditorHeader.copySelectedNodes')],
              [t('guestEditorHeader.ctrlCmdV'), t('guestEditorHeader.pasteCopiedNodesOrClipboardText')],
              [t('guestEditorHeader.ctrlCmdD'), t('guestEditorHeader.duplicateSelectedNodes')],
              [t('guestEditorHeader.deleteBackspace'), t('guestEditorHeader.deleteSelectedNodesOrEdges')],
              [t('guestEditorHeader.escape'), t('guestEditorHeader.deselectAndCancelTheActive')],
            ].map(([shortcut, description]) => (
              <div key={shortcut} className="flex items-center justify-between gap-4 px-3 py-2 text-sm">
                <kbd className="rounded border bg-muted px-2 py-1 font-mono text-xs whitespace-nowrap">{shortcut}</kbd>
                <span className="text-right text-muted-foreground">{description}</span>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {/* Save filename dialog (fallback for browsers without File System Access API) */}
      <Dialog open={showSaveDialog} onOpenChange={setShowSaveDialog}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>{t('guestEditorHeader.saveDiagram')}</DialogTitle>
            <DialogDescription>{t('guestEditorHeader.chooseAFilenameForYourDiagram')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="save-filename">{t('guestEditorHeader.filename')}</Label>
            <div className="flex items-center gap-1">
              <Input
                ref={filenameInputRef}
                id="save-filename"
                value={saveFilename}
                onChange={(e) => setSaveFilename(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleConfirmSave()
                }}
                className="flex-1"
              />
              <span className="text-sm text-muted-foreground shrink-0">{t('guestEditorHeader.cdxJson')}</span>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowSaveDialog(false)}>
              {t('common:cancel')}
            </Button>
            <Button onClick={handleConfirmSave}>
              <Download className="h-4 w-4 mr-2" />
              {t('common:download')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* System Context modal */}
      <GuestSystemContextModal
        open={showSystemContextModal}
        onOpenChange={setShowSystemContextModal}
      />
    </>
  )
}
