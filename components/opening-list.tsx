import { Check } from 'lucide-react'
import type { Opening } from '@/lib/openings'
import { cn } from '@/lib/utils'

type OpeningListProps = {
  openings: Opening[]
  activeId: string
  completed: string[]
  onSelect: (id: string) => void
}

const GROUPS = [
  { side: 'w', title: 'За белых' },
  { side: 'b', title: 'За чёрных' },
] as const

export function OpeningList({ openings, activeId, completed, onSelect }: OpeningListProps) {
  return (
    <nav aria-label="Дебюты" className="flex w-full flex-col gap-4 lg:max-w-60 lg:shrink-0">
      {GROUPS.map((group) => (
        <div key={group.side} className="flex flex-col gap-2">
          <h2 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{group.title}</h2>
          <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0">
            {openings
              .filter((o) => o.side === group.side)
              .map((o) => {
                const active = o.id === activeId
                const done = completed.includes(o.id)
                return (
                  <li key={o.id} className="shrink-0">
                    <button
                      type="button"
                      aria-current={active ? 'true' : undefined}
                      onClick={() => onSelect(o.id)}
                      className={cn(
                        'flex w-full items-center gap-2 rounded-md border px-3 py-2 text-left text-sm whitespace-nowrap transition-colors lg:whitespace-normal',
                        active
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-card text-card-foreground hover:border-primary',
                      )}
                    >
                      <span className="flex-1">{o.name}</span>
                      {done && <Check className="size-4 shrink-0" aria-label="Пройден" />}
                    </button>
                  </li>
                )
              })}
          </ul>
        </div>
      ))}
    </nav>
  )
}
