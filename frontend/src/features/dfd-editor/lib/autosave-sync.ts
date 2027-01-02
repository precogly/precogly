/**
 * Pure state-tracking helpers for diagram autosave concurrency control.
 *
 * Prevents out-of-order save responses, edits made while a save is in flight,
 * and responses from a previously active diagram from clearing dirty state or
 * overwriting newer local/cached state.
 */

export interface AutosaveSyncState {
  activeDiagramId: string
  sessionId: number
  editRevision: number
  lastIssuedSaveSeq: number
  lastAppliedSaveSeq: number
}

export interface SaveToken {
  diagramId: string
  sessionId: number
  editRevision: number
  saveSeq: number
}

export function createAutosaveSyncState(diagramId: string): AutosaveSyncState {
  return {
    activeDiagramId: diagramId,
    sessionId: 0,
    editRevision: 0,
    lastIssuedSaveSeq: 0,
    lastAppliedSaveSeq: 0,
  }
}

export function resetForDiagram(
  state: AutosaveSyncState,
  diagramId: string
): AutosaveSyncState {
  return {
    activeDiagramId: diagramId,
    sessionId: state.sessionId + 1,
    editRevision: 0,
    lastIssuedSaveSeq: state.lastIssuedSaveSeq,
    lastAppliedSaveSeq: state.lastAppliedSaveSeq,
  }
}

export function recordEdit(state: AutosaveSyncState): AutosaveSyncState {
  return {
    ...state,
    editRevision: state.editRevision + 1,
  }
}

export function beginSave(
  state: AutosaveSyncState,
  diagramId: string = state.activeDiagramId
): { state: AutosaveSyncState; token: SaveToken } {
  const saveSeq = state.lastIssuedSaveSeq + 1
  return {
    state: {
      ...state,
      lastIssuedSaveSeq: saveSeq,
    },
    token: {
      diagramId,
      sessionId: state.sessionId,
      editRevision: state.editRevision,
      saveSeq,
    },
  }
}

export interface SaveCompletionDecision {
  state: AutosaveSyncState
  /** True when this response belongs to the currently active diagram and is the newest save so far. */
  shouldApplyToActiveDiagram: boolean
  /** True when no newer edits have been made since this save was started. */
  shouldClearUnsavedChanges: boolean
}

export function completeSave(
  state: AutosaveSyncState,
  token: SaveToken
): SaveCompletionDecision {
  const isActiveSession =
    token.diagramId === state.activeDiagramId &&
    token.sessionId === state.sessionId
  const isLatestSaveForSession = token.saveSeq > state.lastAppliedSaveSeq

  if (!isActiveSession || !isLatestSaveForSession) {
    return {
      state,
      shouldApplyToActiveDiagram: false,
      shouldClearUnsavedChanges: false,
    }
  }

  const nextState: AutosaveSyncState = {
    ...state,
    lastAppliedSaveSeq: token.saveSeq,
  }

  return {
    state: nextState,
    shouldApplyToActiveDiagram: true,
    shouldClearUnsavedChanges: token.editRevision === state.editRevision,
  }
}
