import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Diagram, DiagramNode } from '../types'

// Minimal React hook runtime for Node (vitest.config.ts uses environment: 'node').
// Tracks hook slots, dependency-checked useEffect with cleanups, and re-renders.
type HookSlot =
  | { kind: 'state'; value: unknown }
  | { kind: 'ref'; current: unknown }
  | { kind: 'callback'; fn: unknown; deps: readonly unknown[] }
  | { kind: 'effect'; fn: () => void | (() => void); deps?: readonly unknown[]; cleanup?: () => void }

function depsChanged(prev: readonly unknown[] | undefined, next: readonly unknown[] | undefined): boolean {
  if (!prev || !next) return true
  if (prev.length !== next.length) return true
  return next.some((value, index) => !Object.is(value, prev[index]))
}

const runtime = {
  slots: [] as HookSlot[],
  cursor: 0,
  pendingLayoutEffects: [] as number[],
  pendingEffects: [] as number[],
  dirty: false,
  flushing: false,
  scheduleRender: null as (() => void) | null,
  reset() {
    for (const slot of this.slots) {
      if (slot && slot.kind === 'effect' && slot.cleanup) slot.cleanup()
    }
    this.slots = []
    this.cursor = 0
    this.pendingLayoutEffects = []
    this.pendingEffects = []
    this.dirty = false
    this.flushing = false
  },
  render<T>(fn: () => T, { flushPassiveEffects = true } = {}): T {
    this.cursor = 0
    this.dirty = false
    const result = fn()
    this.flushEffectQueue(this.pendingLayoutEffects)
    if (flushPassiveEffects) {
      this.flushEffectQueue(this.pendingEffects)
    }
    return result
  },
  flushPassiveEffects() {
    this.flushEffectQueue(this.pendingEffects)
  },
  flushEffectQueue(queue: number[]) {
    if (this.flushing) return
    this.flushing = true
    try {
      while (queue.length > 0) {
        const index = queue.shift()!
        const slot = this.slots[index]
        if (slot?.kind === 'effect') {
          if (slot.cleanup) {
            slot.cleanup()
            slot.cleanup = undefined
          }
          const cleanup = slot.fn()
          if (typeof cleanup === 'function') slot.cleanup = cleanup
        }
      }
    } finally {
      this.flushing = false
    }
  },
}

vi.mock('react', () => ({
  useState: <T>(initial: T | (() => T)) => {
    const index = runtime.cursor++
    if (!runtime.slots[index]) {
      const value = typeof initial === 'function' ? (initial as () => T)() : initial
      runtime.slots[index] = { kind: 'state', value }
    }
    const slot = runtime.slots[index] as Extract<HookSlot, { kind: 'state' }>
    const setState = (next: T | ((prev: T) => T)) => {
      const prev = slot.value as T
      const value = typeof next === 'function' ? (next as (prev: T) => T)(prev) : next
      if (!Object.is(prev, value)) {
        slot.value = value
        runtime.dirty = true
      }
    }
    return [slot.value as T, setState]
  },
  useRef: <T>(initial: T) => {
    const index = runtime.cursor++
    if (!runtime.slots[index]) {
      runtime.slots[index] = { kind: 'ref', current: initial }
    }
    return runtime.slots[index] as { current: T }
  },
  useCallback: <T extends (...args: never[]) => unknown>(fn: T, deps: readonly unknown[]) => {
    const index = runtime.cursor++
    const existing = runtime.slots[index] as Extract<HookSlot, { kind: 'callback' }> | undefined
    if (!existing || depsChanged(existing.deps, deps)) {
      runtime.slots[index] = { kind: 'callback', fn, deps }
    }
    return (runtime.slots[index] as Extract<HookSlot, { kind: 'callback' }>).fn as T
  },
  useEffect: (fn: () => void | (() => void), deps?: readonly unknown[]) => {
    const index = runtime.cursor++
    const existing = runtime.slots[index] as Extract<HookSlot, { kind: 'effect' }> | undefined
    if (!existing || depsChanged(existing.deps, deps)) {
      runtime.slots[index] = { kind: 'effect', fn, deps, cleanup: existing?.cleanup }
      runtime.pendingEffects.push(index)
    }
  },
  useLayoutEffect: (fn: () => void | (() => void), deps?: readonly unknown[]) => {
    const index = runtime.cursor++
    const existing = runtime.slots[index] as Extract<HookSlot, { kind: 'effect' }> | undefined
    if (!existing || depsChanged(existing.deps, deps)) {
      runtime.slots[index] = { kind: 'effect', fn, deps, cleanup: existing?.cleanup }
      runtime.pendingLayoutEffects.push(index)
    }
  },
}))

// Controlled API + React Query mocks
interface Deferred<T> {
  promise: Promise<T>
  resolve: (value: T) => void
  reject: (reason?: unknown) => void
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const queryState: {
  diagram: Diagram | undefined
  mutations: Array<{
    isPending: boolean
    lastOptions: {
      mutationFn: (vars: unknown) => Promise<Diagram>
      onSuccess?: (data: Diagram, variables: unknown) => void
    }
    mutate: (vars: unknown) => void
    mutateAsync: (vars: unknown) => Promise<Diagram>
  }>
} = {
  diagram: undefined,
  mutations: [],
}

const queryClientMock = {
  setQueryData: vi.fn(),
  invalidateQueries: vi.fn(),
}

vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => queryClientMock,
  useQuery: () => ({
    data: queryState.diagram,
    isLoading: false,
    isError: false,
    error: null,
  }),
  useMutation: (options: {
    mutationFn: (vars: unknown) => Promise<Diagram>
    onSuccess?: (data: Diagram, variables: unknown) => void
  }) => {
    const slotIndex = runtime.cursor++
    let entry = queryState.mutations[slotIndex]
    if (!entry) {
      const mutateAsync = async (vars: unknown): Promise<Diagram> => {
        entry.isPending = true
        runtime.dirty = true
        runtime.scheduleRender?.()
        try {
          const result = await entry.lastOptions.mutationFn(vars)
          entry.isPending = false
          runtime.dirty = true
          entry.lastOptions.onSuccess?.(result, vars)
          runtime.scheduleRender?.()
          return result
        } catch (err) {
          entry.isPending = false
          runtime.dirty = true
          runtime.scheduleRender?.()
          throw err
        }
      }
      entry = {
        isPending: false,
        lastOptions: options,
        mutate: (vars: unknown) => {
          void mutateAsync(vars)
        },
        mutateAsync,
      }
      queryState.mutations[slotIndex] = entry
    }
    runtime.slots[slotIndex] = { kind: 'ref', current: entry }
    entry.lastOptions = options
    // React Query v5 returns a new mutation result object when mutation state changes
    return {
      isPending: entry.isPending,
      mutate: entry.mutate,
      mutateAsync: entry.mutateAsync,
    }
  },
}))

const patchMock = vi.fn()

vi.mock('@/lib/api', () => ({
  api: {
    get: vi.fn(),
    patch: (...args: unknown[]) => patchMock(...args),
  },
}))

vi.mock('@/features/threat-models/api/threat-models', () => ({
  invalidateUseCaseReaders: vi.fn(),
}))

function makeNode(id: string, label: string): DiagramNode {
  return {
    id,
    type: 'process',
    position: { x: 0, y: 0 },
    data: { label },
  } as DiagramNode
}

function makeDiagram(nodes: DiagramNode[], id = '42'): Diagram {
  return {
    id,
    name: `Test Diagram ${id}`,
    threatModel: 1,
    blueprint: 1,
    diagramType: 'dfd',
    isPrimary: true,
    updatedAt: '2026-12-29T00:00:00Z',
    canvasData: {
      nodes,
      edges: [],
      notationStyle: 'yourdon',
    },
  } as unknown as Diagram
}

async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve()
  }
}

describe('useDiagramState autosave versioning', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    runtime.reset()
    queryState.mutations = []
    patchMock.mockReset()
    queryClientMock.setQueryData.mockReset()
    queryClientMock.invalidateQueries.mockReset()
    vi.stubGlobal('window', {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })
  })

  afterEach(() => {
    runtime.reset()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  async function mountLoadedDiagram(initialNodes: DiagramNode[], initialDiagramId = '42') {
    const { useDiagramState: runDiagramState } = await import('../hooks/useDiagramState')
    // Start loading (diagram undefined), then resolve fetch—matching real network load.
    // (Warm-cache initialLoadRef ordering is tracked separately and intentionally untouched.)
    let currentDiagramId = initialDiagramId
    queryState.diagram = undefined

    let latest!: ReturnType<typeof runDiagramState>
    const rerender = () => {
      do {
        latest = runtime.render(() =>
          runDiagramState({ diagramId: currentDiagramId, autoSaveInterval: 30_000 })
        )
      } while (runtime.dirty)
    }
    runtime.scheduleRender = rerender

    rerender()
    queryState.diagram = makeDiagram(initialNodes, currentDiagramId)
    rerender()
    return {
      getLatest: () => latest,
      rerender,
      switchDiagram: (nextDiagramId: string, nextNodes: DiagramNode[]) => {
        currentDiagramId = nextDiagramId
        queryState.diagram = undefined
        rerender()
        queryState.diagram = makeDiagram(nextNodes, nextDiagramId)
        rerender()
      },
      commitDiagramSwitchBeforePassiveEffects: (nextDiagramId: string, nextNodes: DiagramNode[]) => {
        currentDiagramId = nextDiagramId
        queryState.diagram = makeDiagram(nextNodes, nextDiagramId)
        latest = runtime.render(
          () => runDiagramState({ diagramId: currentDiagramId, autoSaveInterval: 30_000 }),
          { flushPassiveEffects: false }
        )
      },
      flushPassiveEffects: () => {
        runtime.flushPassiveEffects()
      },
    }
  }

  it('clears hasUnsavedChanges and merges backend IDs on a normal save without extra requests', async () => {
    const initialNode = makeNode('n1', 'Initial')
    const editedNode = makeNode('n2', 'Edited')
    const savedNode = { ...editedNode, data: { ...editedNode.data, componentId: 101 } } as DiagramNode
    patchMock.mockResolvedValueOnce(makeDiagram([initialNode, savedNode]))

    const { getLatest, rerender } = await mountLoadedDiagram([initialNode])
    getLatest().setNodes([initialNode, editedNode])
    rerender()
    expect(getLatest().hasUnsavedChanges).toBe(true)

    await vi.advanceTimersByTimeAsync(30_000)
    await Promise.resolve()
    await Promise.resolve()
    rerender()

    expect(patchMock).toHaveBeenCalledTimes(1)
    expect(getLatest().hasUnsavedChanges).toBe(false)
    expect((getLatest().nodes[1].data as { componentId?: number }).componentId).toBe(101)
    expect(queryClientMock.setQueryData).toHaveBeenCalledTimes(1)

    // No extra autosave loops after a clean save
    await vi.advanceTimersByTimeAsync(60_000)
    rerender()
    expect(patchMock).toHaveBeenCalledTimes(1)
  })

  it('keeps hasUnsavedChanges true and autosaves the latest state when an edit occurs during an in-flight save', async () => {
    const initialNode = makeNode('n1', 'Initial')
    const edit1Node = makeNode('n2', 'Edit 1')
    const edit2Node = makeNode('n3', 'Edit 2')
    const savedEdit1Node = { ...edit1Node, data: { ...edit1Node.data, componentId: 201 } } as DiagramNode

    const patch1 = createDeferred<Diagram>()
    const patch2 = createDeferred<Diagram>()
    patchMock
      .mockImplementationOnce(() => patch1.promise)
      .mockImplementationOnce(() => patch2.promise)

    const { getLatest, rerender } = await mountLoadedDiagram([initialNode])
    expect(getLatest().nodes.map((n) => n.id)).toEqual(['n1'])
    expect(getLatest().hasUnsavedChanges).toBe(false)

    // 1. Edit 1 occurs -> dirty, autosave timer T1 scheduled for 30s
    getLatest().setNodes([initialNode, edit1Node])
    rerender()
    expect(getLatest().hasUnsavedChanges).toBe(true)

    // 2. Autosave timer T1 fires -> PATCH #1 starts with [n1, n2] (stays pending)
    await vi.advanceTimersByTimeAsync(30_000)
    await flushMicrotasks()
    rerender()
    expect(patchMock).toHaveBeenCalledTimes(1)
    expect((patchMock.mock.calls[0][1] as { canvas_data: { nodes: DiagramNode[] } }).canvas_data.nodes.map((n) => n.id)).toEqual([
      'n1',
      'n2',
    ])

    // 3. Edit 2 occurs while PATCH #1 is still in flight -> [n1, n2, n3]
    getLatest().setNodes([initialNode, edit1Node, edit2Node])
    rerender()
    expect(getLatest().nodes.map((n) => n.id)).toEqual(['n1', 'n2', 'n3'])
    expect(getLatest().hasUnsavedChanges).toBe(true)

    // 4. PATCH #1 resolves (server saved [n1, n2] with componentId 201, NOT n3)
    patch1.resolve(makeDiagram([initialNode, savedEdit1Node]))
    await flushMicrotasks()
    rerender()

    // Local state keeps Edit 2 AND receives backend ID for n2
    expect(getLatest().nodes.map((n) => n.id)).toEqual(['n1', 'n2', 'n3'])
    expect((getLatest().nodes[1].data as { componentId?: number }).componentId).toBe(201)
    expect(getLatest().hasUnsavedChanges).toBe(true)

    // 5. Subsequent autosave fires PATCH #2 with the latest state [n1, n2, n3]
    await vi.advanceTimersByTimeAsync(30_000)
    await flushMicrotasks()
    rerender()
    expect(patchMock).toHaveBeenCalledTimes(2)
    expect((patchMock.mock.calls[1][1] as { canvas_data: { nodes: DiagramNode[] } }).canvas_data.nodes.map((n) => n.id)).toEqual([
      'n1',
      'n2',
      'n3',
    ])

    // 6. PATCH #2 resolves -> now clean, no further autosave fires
    patch2.resolve(makeDiagram([initialNode, savedEdit1Node, edit2Node]))
    await flushMicrotasks()
    rerender()
    expect(getLatest().hasUnsavedChanges).toBe(false)

    await vi.advanceTimersByTimeAsync(60_000)
    rerender()
    expect(patchMock).toHaveBeenCalledTimes(2)
  })

  it('serializes overlapping saves for the same diagram so an older PATCH never overtakes a newer one', async () => {
    const initialNode = makeNode('n1', 'Initial')
    const edit1Node = makeNode('n2', 'Edit 1')
    const edit2Node = makeNode('n3', 'Edit 2')

    const patch1 = createDeferred<Diagram>()
    const patch2 = createDeferred<Diagram>()
    patchMock
      .mockImplementationOnce(() => patch1.promise)
      .mockImplementationOnce(() => patch2.promise)

    const { getLatest, rerender } = await mountLoadedDiagram([initialNode])

    // Save #1 (version 1) starts immediately
    getLatest().setNodes([initialNode, edit1Node])
    rerender()
    const save1 = getLatest().saveNow()
    await Promise.resolve()

    // Edit 2 + Save #2 (version 2) queued behind Save #1
    getLatest().setNodes([initialNode, edit1Node, edit2Node])
    rerender()
    const save2 = getLatest().saveNow()
    await Promise.resolve()

    // Only Save #1 is in flight on the wire
    expect(patchMock).toHaveBeenCalledTimes(1)

    // Save #1 resolves -> dirty stays true (v2 unsaved), and Save #2 now begins
    patch1.resolve(makeDiagram([initialNode, edit1Node]))
    await save1
    await Promise.resolve()
    rerender()
    expect(getLatest().hasUnsavedChanges).toBe(true)
    expect(patchMock).toHaveBeenCalledTimes(2)
    expect((patchMock.mock.calls[1][1] as { canvas_data: { nodes: DiagramNode[] } }).canvas_data.nodes.map((n) => n.id)).toEqual([
      'n1',
      'n2',
      'n3',
    ])

    // Save #2 resolves -> cache has latest diagram and state is clean
    const newerDiagram = makeDiagram([initialNode, edit1Node, edit2Node])
    patch2.resolve(newerDiagram)
    await save2
    rerender()
    expect(getLatest().hasUnsavedChanges).toBe(false)
    expect(queryClientMock.setQueryData).toHaveBeenLastCalledWith(['diagram', '42'], newerDiagram)
  })

  it('orders same-version notation override saves and keeps dirty state until the newer override saves', async () => {
    const initialNode = makeNode('n1', 'Initial')
    const patch1 = createDeferred<Diagram>()
    const patch2 = createDeferred<Diagram>()
    patchMock
      .mockImplementationOnce(() => patch1.promise)
      .mockImplementationOnce(() => patch2.promise)

    const { getLatest, rerender } = await mountLoadedDiagram([initialNode])

    // Initial edit sets version = 1
    getLatest().setNodes([initialNode])
    rerender()
    expect(getLatest().hasUnsavedChanges).toBe(true)

    // First save uses default 'yourdon' notation
    const save1 = getLatest().saveNow('yourdon')
    await Promise.resolve()
    // Second save overrides notation to 'dfd3' without another node/edge edit
    const save2 = getLatest().saveNow('dfd3')
    await Promise.resolve()

    expect(patchMock).toHaveBeenCalledTimes(1)
    expect((patchMock.mock.calls[0][1] as { canvas_data: { notationStyle?: string } }).canvas_data.notationStyle).toBe('yourdon')

    // Save #1 finishes -> must NOT clear dirty flag because Save #2 bumped editVersion for 'dfd3'
    patch1.resolve(makeDiagram([initialNode]))
    await save1
    await Promise.resolve()
    rerender()
    expect(getLatest().hasUnsavedChanges).toBe(true)
    expect(patchMock).toHaveBeenCalledTimes(2)
    expect((patchMock.mock.calls[1][1] as { canvas_data: { notationStyle?: string } }).canvas_data.notationStyle).toBe('dfd3')

    // Save #2 finishes -> now clean
    patch2.resolve(makeDiagram([initialNode]))
    await save2
    rerender()
    expect(getLatest().hasUnsavedChanges).toBe(false)
  })

  it('prevents an in-flight save for Diagram A from mutating Diagram B state or cache after switching diagramId', async () => {
    const nodeA = makeNode('a1', 'Diagram A')
    const nodeAEdit = makeNode('a2', 'Diagram A Edit')
    const nodeB = makeNode('b1', 'Diagram B')
    const nodeBEdit = makeNode('b2', 'Diagram B Edit')
    const savedA = { ...nodeAEdit, data: { ...nodeAEdit.data, componentId: 901 } } as DiagramNode

    const patchA = createDeferred<Diagram>()
    patchMock.mockImplementationOnce(() => patchA.promise)

    const { getLatest, rerender, switchDiagram } = await mountLoadedDiagram([nodeA], '42')

    // Start save on Diagram A ('42')
    getLatest().setNodes([nodeA, nodeAEdit])
    rerender()
    const saveA = getLatest().saveNow()
    await flushMicrotasks()
    expect(patchMock).toHaveBeenCalledTimes(1)
    expect(patchMock.mock.calls[0][0]).toBe('/diagrams/42/')

    // Switch to Diagram B ('99') and make an unsaved edit before Diagram A finishes
    switchDiagram('99', [nodeB])
    getLatest().setNodes([nodeB, nodeBEdit])
    rerender()
    expect(getLatest().nodes.map((n) => n.id)).toEqual(['b1', 'b2'])
    expect(getLatest().hasUnsavedChanges).toBe(true)

    // Resolve Diagram A's save
    const diagramAResponse = makeDiagram([nodeA, savedA], '42')
    patchA.resolve(diagramAResponse)
    await saveA
    rerender()

    // Cache write targets Diagram A ONLY, never Diagram B
    expect(queryClientMock.setQueryData).toHaveBeenCalledTimes(1)
    expect(queryClientMock.setQueryData).toHaveBeenCalledWith(['diagram', '42'], diagramAResponse)
    // Diagram B's local nodes and dirty state remain untouched
    expect(getLatest().nodes.map((n) => n.id)).toEqual(['b1', 'b2'])
    expect(getLatest().hasUnsavedChanges).toBe(true)
  })

  it('guards Diagram B immediately after commit even before passive effects run', async () => {
    const nodeA = makeNode('a1', 'Diagram A')
    const nodeAEdit = makeNode('a2', 'Diagram A Edit')
    const nodeB = makeNode('b1', 'Diagram B')
    const savedA = { ...nodeAEdit, data: { ...nodeAEdit.data, componentId: 902 } } as DiagramNode

    const patchA = createDeferred<Diagram>()
    patchMock.mockImplementationOnce(() => patchA.promise)

    const { getLatest, rerender, commitDiagramSwitchBeforePassiveEffects, flushPassiveEffects } =
      await mountLoadedDiagram([nodeA], '42')

    getLatest().setNodes([nodeA, nodeAEdit])
    rerender()
    const saveA = getLatest().saveNow()
    await flushMicrotasks()

    // Commit Diagram B (layout effects run, passive effects have NOT flushed yet)
    commitDiagramSwitchBeforePassiveEffects('99', [nodeB])

    // Resolve Diagram A's save in that exact window before passive effects run
    const diagramAResponse = makeDiagram([nodeA, savedA], '42')
    patchA.resolve(diagramAResponse)
    await saveA
    flushPassiveEffects()
    rerender()

    // Cache write targets Diagram A only; onSuccess returned early before merging IDs or clearing dirty flag
    expect(queryClientMock.setQueryData).toHaveBeenCalledTimes(1)
    expect(queryClientMock.setQueryData).toHaveBeenCalledWith(['diagram', '42'], diagramAResponse)
    expect((getLatest().nodes[1].data as { componentId?: number }).componentId).toBeUndefined()
    expect(getLatest().hasUnsavedChanges).toBe(true)
  })

  it('does not block queued saves or emit unhandled rejections when a PATCH rejects', async () => {
    const initialNode = makeNode('n1', 'Initial')
    const edit1Node = makeNode('n2', 'Edit 1')
    const edit2Node = makeNode('n3', 'Edit 2')

    const unhandled: unknown[] = []
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason)
    }
    process.on('unhandledRejection', onUnhandled)

    try {
      const patch1 = createDeferred<Diagram>()
      const patch2 = createDeferred<Diagram>()
      patchMock
        .mockImplementationOnce(() => patch1.promise)
        .mockImplementationOnce(() => patch2.promise)

      const { getLatest, rerender } = await mountLoadedDiagram([initialNode])

      getLatest().setNodes([initialNode, edit1Node])
      rerender()
      const save1 = getLatest().saveNow()
      const save1Handled = save1.catch((err: unknown) => err)
      await flushMicrotasks()

      getLatest().setNodes([initialNode, edit1Node, edit2Node])
      rerender()
      const save2 = getLatest().saveNow()
      await flushMicrotasks()

      expect(patchMock).toHaveBeenCalledTimes(1)

      // Reject Save #1 -> must NOT produce an unhandledRejection or stall Save #2
      patch1.reject(new Error('network failure'))
      const err = await save1Handled
      expect(err).toBeInstanceOf(Error)
      await flushMicrotasks()

      // Save #2 starts and completes normally
      expect(patchMock).toHaveBeenCalledTimes(2)
      const diagram2 = makeDiagram([initialNode, edit1Node, edit2Node])
      patch2.resolve(diagram2)
      await save2
      await flushMicrotasks()
      rerender()

      expect(getLatest().hasUnsavedChanges).toBe(false)
      expect(queryClientMock.setQueryData).toHaveBeenCalledWith(['diagram', '42'], diagram2)
      expect(unhandled).toEqual([])
    } finally {
      process.off('unhandledRejection', onUnhandled)
    }
  })
})
