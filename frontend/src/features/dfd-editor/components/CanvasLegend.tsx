import { Panel } from '@xyflow/react'
import { useState } from 'react'
import { useDFDNotation } from '../context/DFDNotationContext'
import { Button } from '@/components/ui/button'
import { Lock, ShieldCheck, Unlock } from 'lucide-react'

const FIXED_SHAPES = [
    { label: 'Human Actor', className: 'h-4 w-7 rounded border-2 border-green-200 bg-green-50 diagram-dark:border-green-700 diagram-dark:bg-green-950' },
    { label: 'System Actor', className: 'h-4 w-7 border-2 border-slate-400 bg-slate-50 diagram-dark:border-slate-700 diagram-dark:bg-card' },
    { label: 'Trust Zone', className: 'h-4 w-7 rounded border-2 border-dashed border-slate-400' },
    { label: 'System Scope', className: 'h-4 w-7 rounded border-2 border-slate-300 bg-slate-500/10 diagram-dark:border-slate-700' }
]

const GREEN_BADGE = 'bg-green-100 text-green-700 diagram-dark:bg-green-950 diagram-dark:text-green-300'
const RED_BADGE = 'bg-red-100 text-red-700 diagram-dark:bg-red-950 diagram-dark:text-red-300'

const FLOW_BADGES = [
    { label: 'Encrypted', icon: Lock, className: GREEN_BADGE },
    { label: 'Not Encrypted', icon: Unlock, className: RED_BADGE },
    { label: 'Authenticated', icon: ShieldCheck, className: GREEN_BADGE }
]

export function CanvasLegendList() {
    const { notationStyle } = useDFDNotation()
    const isYourdon = notationStyle === 'yourdon'
    return (
        <ul className="mb-1 space-y-1 rounded-md border bg-background/90 p-2 text-[11px] shadow-sm">
            <li className="flex items-center gap-2">
                <span
                    aria-hidden="true"
                    className={
                        isYourdon
                            ? 'mx-1 h-5 w-5 rounded-full border-2 border-blue-200 bg-blue-50 diagram-dark:border-blue-700 diagram-dark:bg-blue-950'
                            : 'h-4 w-7 rounded border-2 border-blue-200 bg-blue-50 diagram-dark:border-blue-700 diagram-dark:bg-blue-950'
                    }
                />
                Process
            </li>
            <li className="flex items-center gap-2">
                <span
                    aria-hidden="true"
                    className={
                        isYourdon
                            ? 'h-4 w-7 border-y-2 border-purple-200 bg-purple-50 diagram-dark:border-purple-700 diagram-dark:bg-purple-950'
                            : 'h-4 w-7 rounded border-2 border-purple-200 bg-purple-50 diagram-dark:border-purple-700 diagram-dark:bg-purple-950'
                    }
                />
                Data Store
            </li>
            {FIXED_SHAPES.map((item) => (
                <li key={item.label} className="flex items-center gap-2">
                    <span aria-hidden="true" className={item.className} />
                    {item.label}
                </li>
            ))}
            {FLOW_BADGES.map((badge) => (
                <li key={badge.label} className="flex items-center gap-2">
                    <span aria-hidden="true" className="flex w-7 justify-center">
                        <span className={`rounded p-1 ${badge.className}`}>
                            <badge.icon className="h-3 w-3" />
                        </span>
                    </span>
                    {badge.label}
                </li>

            ))}
            <li className="flex items-center gap-2">
                <span aria-hidden="true" className="flex w-7 justify-center">
                    <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-500 px-1 text-xs font-bold text-white">
                        3
                    </span>
                </span>
                Active threats
            </li>
        </ul>
    )
}

export function CanvasLegend() {
    const [isOpen, setIsOpen] = useState(false)
    return (
        <Panel position="bottom-right" className="flex flex-col items-end">
            {isOpen && <CanvasLegendList/>}
            <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 cursor-pointer text-xs"
                aria-expanded={isOpen}
                onClick={() => setIsOpen(!isOpen)}
            >
                Legend
            </Button>
        </Panel>
    )
}