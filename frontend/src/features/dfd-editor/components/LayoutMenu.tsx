import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalSpaceAround,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalSpaceAround,
  ChevronDown,
  Workflow,
  type LucideIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { LayoutActions } from '../hooks/useLayoutActions'
import {
  MIN_NODES_TO_ALIGN,
  MIN_NODES_TO_DISTRIBUTE,
  getArrangeableNodes,
  type Alignment,
  type DistributionAxis,
} from '../lib/arrange'
import { AUTO_LAYOUTS } from '../lib/auto-layout'
import type { DiagramNode } from '../types'
import type { DFDNotationStyle } from '../types/notation'

const ALIGNMENTS: { value: Alignment; label: string; icon: LucideIcon }[] = [
  { value: 'left', label: 'Left', icon: AlignStartVertical },
  { value: 'center', label: 'Center', icon: AlignCenterVertical },
  { value: 'right', label: 'Right', icon: AlignEndVertical },
  { value: 'top', label: 'Top', icon: AlignStartHorizontal },
  { value: 'middle', label: 'Middle', icon: AlignCenterHorizontal },
  { value: 'bottom', label: 'Bottom', icon: AlignEndHorizontal },
]

const DISTRIBUTIONS: { value: DistributionAxis; label: string; icon: LucideIcon }[] = [
  { value: 'horizontal', label: 'Horizontally', icon: AlignHorizontalSpaceAround },
  { value: 'vertical', label: 'Vertically', icon: AlignVerticalSpaceAround },
]

interface LayoutMenuProps {
  nodes: DiagramNode[]
  /** Null while the 2D canvas is out of sight: nothing can be arranged then. */
  actions: LayoutActions | null
  notationStyle: DFDNotationStyle
  onNotationChange: (notation: DFDNotationStyle) => void
}

/** Toolbar menu for how the diagram looks: automatic layouts, tools for the selected elements, and the notation. */
export function LayoutMenu({ nodes, actions, notationStyle, onNotationChange }: LayoutMenuProps) {
  const selectedCount = actions ? getArrangeableNodes(nodes).length : 0

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="h-8 gap-1.5 text-xs"
          aria-label="Layout"
          title="Layout"
        >
          <Workflow className="h-4 w-4" />
          <span className="hidden xl:inline">Layout</span>
          <ChevronDown className="hidden h-3 w-3 xl:inline" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel className="text-xs text-muted-foreground">Auto layout</DropdownMenuLabel>
        {AUTO_LAYOUTS.map(({ id, name, digit }) => (
          <DropdownMenuItem key={id} onClick={() => actions?.autoLayout(id)} disabled={!actions || nodes.length === 0}>
            {name}
            <DropdownMenuShortcut>Alt+{digit}</DropdownMenuShortcut>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-xs text-muted-foreground">Selected elements</DropdownMenuLabel>
        <SelectionSubmenu
          label="Align"
          minCount={MIN_NODES_TO_ALIGN}
          selectedCount={selectedCount}
          items={ALIGNMENTS}
          onPick={(value) => actions?.align(value)}
        />
        <SelectionSubmenu
          label="Distribute"
          minCount={MIN_NODES_TO_DISTRIBUTE}
          selectedCount={selectedCount}
          items={DISTRIBUTIONS}
          onPick={(value) => actions?.distribute(value)}
        />
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-xs text-muted-foreground">Notation</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={notationStyle}
          onValueChange={(value) => onNotationChange(value as DFDNotationStyle)}
        >
          <DropdownMenuRadioItem value="dfd3">DFD3</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="yourdon">Yourdon</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

interface SelectionSubmenuProps<T extends string> {
  label: string
  minCount: number
  selectedCount: number
  items: { value: T; label: string; icon: LucideIcon }[]
  onPick: (value: T) => void
}

/** A submenu that needs a selection; until there is one, it says how many elements to select. */
function SelectionSubmenu<T extends string>({ label, minCount, selectedCount, items, onPick }: SelectionSubmenuProps<T>) {
  if (selectedCount < minCount) {
    return (
      <DropdownMenuItem disabled>
        {label}
        <span className="ml-auto text-xs">Select {minCount} or more</span>
      </DropdownMenuItem>
    )
  }
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>{label}</DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        {items.map(({ value, label: itemLabel, icon: Icon }) => (
          <DropdownMenuItem key={value} onClick={() => onPick(value)}>
            <Icon className="h-4 w-4 mr-2" />
            {itemLabel}
          </DropdownMenuItem>
        ))}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}
