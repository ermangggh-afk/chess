import type { OpeningMove } from '@/lib/openings'
import { cn } from '@/lib/utils'

type MoveListProps = {
  moves: OpeningMove[]
  ply: number
  hideFuture: boolean
  onJump?: (ply: number) => void
}

export function MoveList({ moves, ply, hideFuture, onJump }: MoveListProps) {
  const rows = Array.from({ length: Math.ceil(moves.length / 2) }, (_, i) => i)

  function cell(index: number) {
    const move = moves[index]
    if (!move) return <span />
    const played = index < ply
    const current = index === ply - 1
    const text = hideFuture && !played ? '···' : move.san
    return (
      <button
        type="button"
        disabled={!onJump}
        onClick={() => onJump?.(index + 1)}
        className={cn(
          'rounded px-2 py-1 text-left transition-colors disabled:cursor-default',
          current && 'bg-accent text-accent-foreground',
          !current && played && 'text-foreground',
          !played && 'text-muted-foreground',
          onJump && !current && 'hover:bg-secondary',
        )}
      >
        {text}
      </button>
    )
  }

  return (
    <div className="rounded-lg border border-border bg-card">
      <h3 className="border-b border-border px-4 py-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
        Бланк записи
      </h3>
      <ol className="grid max-h-64 grid-cols-[2.5rem_1fr_1fr] gap-y-0.5 overflow-y-auto p-2 font-mono text-sm">
        {rows.map((row) => (
          <li key={row} className="contents">
            <span className="px-2 py-1 text-muted-foreground">{row + 1}.</span>
            {cell(row * 2)}
            {cell(row * 2 + 1)}
          </li>
        ))}
      </ol>
    </div>
  )
}
