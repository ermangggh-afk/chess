'use client'

import { useState } from 'react'
import { Check, Crown } from 'lucide-react'
import type { Opening } from '@/lib/openings'
import { cn } from '@/lib/utils'

type OpeningListProps = {
  openings: Opening[]
  activeId: string
  completed: string[]
  mastered?: string[]
  onSelect: (id: string) => void
}

const GROUPS = [
  { side: 'w', title: 'За белых' },
  { side: 'b', title: 'За чёрных' },
] as const

const LEVELS = ['Все', 'Новичок', 'Средний', 'Продвинутый'] as const

export function OpeningList({ openings, activeId, completed, mastered = [], onSelect }: OpeningListProps) {
  const [levelFilter, setLevelFilter] = useState<(typeof LEVELS)[number]>('Все')
  const filtered = levelFilter === 'Все' ? openings : openings.filter((o) => o.level === levelFilter)

  return (
    <nav aria-label="Дебюты" className="flex w-full flex-col gap-3 lg:max-w-64 lg:shrink-0">
      <div className="flex flex-wrap gap-1">
        {LEVELS.map((lvl) => (
          <button
            key={lvl}
            type="button"
            onClick={() => setLevelFilter(lvl)}
            className={cn(
              'rounded-md px-2 py-1 text-xs font-medium transition-colors',
              levelFilter === lvl
                ? 'bg-primary text-primary-foreground'
                : 'bg-secondary/70 text-muted-foreground hover:text-foreground',
            )}
          >
            {lvl}
          </button>
        ))}
      </div>

      {GROUPS.map((group) => {
        const items = filtered.filter((o) => o.side === group.side)
        if (!items.length) return null
        return (
          <div key={group.side} className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{group.title}</h2>
              <span className="font-mono text-[11px] text-muted-foreground">
                {items.filter((o) => completed.includes(o.id)).length}/{items.length}
              </span>
            </div>
            <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0">
              {items.map((o) => {
                const active = o.id === activeId
                const done = completed.includes(o.id)
                const isMastered = mastered.includes(o.id)
                return (
                  <li key={o.id} className="shrink-0">
                    <button
                      type="button"
                      onClick={() => onSelect(o.id)}
                      className={cn(
                        'flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors',
                        active
                          ? 'border-primary bg-primary text-primary-foreground font-medium'
                          : 'border-border bg-card text-foreground hover:border-primary/50',
                      )}
                    >
                      <span className="truncate">{o.name}</span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        <span className={cn('font-mono text-[10px] opacity-75', active ? 'text-primary-foreground' : 'text-muted-foreground')}>{o.eco}</span>
                        {isMastered ? <Crown className="size-3.5 text-amber-400" /> : done ? <Check className="size-3.5 text-emerald-400" /> : null}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        )
      })}
    </nav>
  )
}
