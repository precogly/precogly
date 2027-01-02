import { describe, expect, it } from 'vitest'
import {
  beginSave,
  completeSave,
  createAutosaveSyncState,
  recordEdit,
  resetForDiagram,
} from '../lib/autosave-sync'

describe('autosave-sync', () => {
  it('clears unsaved changes when no edits occurred during save', () => {
    let state = createAutosaveSyncState('diagram-1')
    state = recordEdit(state)

    const started = beginSave(state)
    state = started.state

    const result = completeSave(state, started.token)
    expect(result.shouldApplyToActiveDiagram).toBe(true)
    expect(result.shouldClearUnsavedChanges).toBe(true)
  })

  it('keeps unsaved changes when a newer edit occurs while a save is in flight', () => {
    let state = createAutosaveSyncState('diagram-1')
    state = recordEdit(state) // rev 1

    const save1 = beginSave(state)
    state = save1.state

    // User makes another edit before save1 completes
    state = recordEdit(state) // rev 2

    const result = completeSave(state, save1.token)
    expect(result.shouldApplyToActiveDiagram).toBe(true)
    expect(result.shouldClearUnsavedChanges).toBe(false)
  })

  it('ignores out-of-order older save responses after a newer save completes', () => {
    let state = createAutosaveSyncState('diagram-1')
    state = recordEdit(state) // rev 1
    const save1 = beginSave(state)
    state = save1.state

    state = recordEdit(state) // rev 2
    const save2 = beginSave(state)
    state = save2.state

    // Newer save2 completes first
    const res2 = completeSave(state, save2.token)
    state = res2.state
    expect(res2.shouldApplyToActiveDiagram).toBe(true)
    expect(res2.shouldClearUnsavedChanges).toBe(true)

    // Older save1 completes later — must be ignored
    const res1 = completeSave(state, save1.token)
    expect(res1.shouldApplyToActiveDiagram).toBe(false)
    expect(res1.shouldClearUnsavedChanges).toBe(false)
  })

  it('ignores responses from a previously active diagram after switching diagrams', () => {
    let state = createAutosaveSyncState('diagram-1')
    state = recordEdit(state)
    const saveForDiagram1 = beginSave(state)
    state = saveForDiagram1.state

    // User switches to diagram-2 before diagram-1 save finishes
    state = resetForDiagram(state, 'diagram-2')
    state = recordEdit(state)

    const result = completeSave(state, saveForDiagram1.token)
    expect(result.shouldApplyToActiveDiagram).toBe(false)
    expect(result.shouldClearUnsavedChanges).toBe(false)
  })

  it('ignores stale responses after switching A -> B -> A with a new edit', () => {
    let state = createAutosaveSyncState('diagram-1')
    state = recordEdit(state) // rev 1 in session 0
    const oldSave = beginSave(state)
    state = oldSave.state

    state = resetForDiagram(state, 'diagram-2')
    state = resetForDiagram(state, 'diagram-1')
    state = recordEdit(state) // rev 1 in session 2

    const result = completeSave(state, oldSave.token)
    expect(result.shouldApplyToActiveDiagram).toBe(false)
    expect(result.shouldClearUnsavedChanges).toBe(false)
  })

  it('allows subsequent saves to succeed after an earlier save fails', () => {
    let state = createAutosaveSyncState('diagram-1')
    state = recordEdit(state) // rev 1

    const failedSave = beginSave(state)
    state = failedSave.state
    // failedSave rejects (completeSave is not called)

    const retrySave = beginSave(state)
    state = retrySave.state

    const result = completeSave(state, retrySave.token)
    expect(result.shouldApplyToActiveDiagram).toBe(true)
    expect(result.shouldClearUnsavedChanges).toBe(true)
  })
})
