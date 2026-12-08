'use client'

import type { ReactNode } from 'react'
import type { Chess, Color, PieceSymbol, Square } from 'chess.js'
import { cn } from '@/lib/utils'

const GLYPHS: Record<PieceSymbol, string> = {
  k: '\u265A\uFE0E',
  q: '\u265B\uFE0E',
  r: '\u265C\uFE0E',
  b: '\u265D\uFE0E',
  n: '\u265E\uFE0E',
  p: '\u265F\uFE0E',
}

const PIECE_NAMES: Record<PieceSymbol, string> = {
  k: 'король',
  q: 'ферзь',
  r: 'ладья',
  b: 'слон',
  n: 'конь',
  p: 'пешка',
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']

type ChessBoardProps = {
  game: Chess
  orientation: Color
  selected: Square | null
  targets: Square[]
  lastMove: { from: Square; to: Square } | null
  hint: Square[]
  error: Square | null
  interactive: boolean
  onSquareClick: (square: Square) => void
  arrows?: BoardArrow[]
  badge?: { square: Square; content: ReactNode }
}

export type BoardArrow = { from: Square; to: Square; color: string }

function squareCenter(square: Square, orientation: Color) {
  const file = square.charCodeAt(0) - 97
  const rank = Number(square[1])
  const x = orientation === 'w' ? file : 7 - file
  const y = orientation === 'w' ? 8 - rank : rank - 1
  return { x, y }
}

function ArrowLayer({ arrows, orientation }: { arrows: BoardArrow[]; orientation: Color }) {
  return (
    <svg aria-hidden viewBox="0 0 8 8" className="pointer-events-none absolute inset-0 size-full">
      {arrows.map(({ from, to, color }) => {
        const a = squareCenter(from, orientation)
        const b = squareCenter(to, orientation)
        const x1 = a.x + 0.5
        const y1 = a.y + 0.5
        const x2 = b.x + 0.5
        const y2 = b.y + 0.5
        const len = Math.hypot(x2 - x1, y2 - y1)
        const ux = (x2 - x1) / len
        const uy = (y2 - y1) / len
        const head = 0.42
        const bx = x2 - ux * head
        const by = y2 - uy * head
        const px = -uy * 0.24
        const py = ux * 0.24
        return (
          <g key={`${from}${to}`} opacity={0.85}>
            <line x1={x1} y1={y1} x2={bx} y2={by} stroke={color} strokeWidth={0.18} strokeLinecap="round" />
            <polygon points={`${x2},${y2} ${bx + px},${by + py} ${bx - px},${by - py}`} fill={color} />
          </g>
        )
      })}
    </svg>
  )
}

export function ChessBoard({
  game,
  orientation,
  selected,
  targets,
  lastMove,
  hint,
  error,
  interactive,
  onSquareClick,
  arrows,
  badge,
}: ChessBoardProps) {
  const board = game.board()
  const rows = orientation === 'w' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0]
  const cols = orientation === 'w' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0]
  const badgePos = badge ? squareCenter(badge.square, orientation) : null

  return (
    <div className="relative w-full">
    <div
      role="grid"
      aria-label="Шахматная доска"
      className="grid aspect-square w-full grid-cols-8 grid-rows-8 overflow-hidden rounded-md border-4 border-board-frame shadow-2xl"
    >
      {rows.map((r, rowIndex) =>
        cols.map((c, colIndex) => {
          const square = `${FILES[c]}${8 - r}` as Square
          const piece = board[r][c]
          const isLight = (r + c) % 2 === 0
          const isTarget = targets.includes(square)
          const isLast = lastMove?.from === square || lastMove?.to === square
          const label = piece
            ? `${square}, ${piece.color === 'w' ? 'белый' : 'чёрный'} ${PIECE_NAMES[piece.type]}`
            : square

          return (
            <button
              key={square}
              type="button"
              role="gridcell"
              aria-label={label}
              aria-pressed={selected === square}
              disabled={!interactive}
              onClick={() => onSquareClick(square)}
              className={cn(
                'relative flex min-h-0 min-w-0 items-center justify-center overflow-hidden select-none disabled:cursor-default',
                isLight ? 'bg-square-light' : 'bg-square-dark',
                interactive && 'cursor-pointer',
              )}
            >
              {isLast && <span aria-hidden className="absolute inset-0 bg-accent/45" />}
              {hint.includes(square) && (
                <span aria-hidden className="absolute inset-0 animate-pulse bg-accent/70" />
              )}
              {selected === square && (
                <span aria-hidden className="absolute inset-0 ring-4 ring-inset ring-accent" />
              )}
              {error === square && <span aria-hidden className="absolute inset-0 bg-destructive/60" />}

              {colIndex === 0 && (
                <span
                  aria-hidden
                  className={cn(
                    'absolute top-0.5 left-1 font-mono text-[10px] font-semibold leading-none',
                    isLight ? 'text-square-dark' : 'text-square-light',
                  )}
                >
                  {8 - r}
                </span>
              )}
              {rowIndex === 7 && (
                <span
                  aria-hidden
                  className={cn(
                    'absolute right-1 bottom-0.5 font-mono text-[10px] font-semibold leading-none',
                    isLight ? 'text-square-dark' : 'text-square-light',
                  )}
                >
                  {FILES[c]}
                </span>
              )}

              {piece && (
                <span
                  aria-hidden
                  className={cn(
                    'relative text-[min(9vw,3.25rem)] leading-none',
                    piece.color === 'w' ? 'piece-white' : 'piece-black',
                  )}
                >
                  {GLYPHS[piece.type]}
                </span>
              )}

              {isTarget && (
                <span
                  aria-hidden
                  className={cn(
                    'absolute rounded-full',
                    piece ? 'inset-1 border-4 border-board-frame/40' : 'size-1/4 bg-board-frame/35',
                  )}
                />
              )}
            </button>
          )
        }),
      )}
    </div>
      {arrows && arrows.length > 0 && (
        <div className="pointer-events-none absolute inset-1">
          <ArrowLayer arrows={arrows} orientation={orientation} />
        </div>
      )}
      {badge && badgePos && (
        <div className="pointer-events-none absolute inset-1">
          <div
            className="absolute -translate-x-2/3 -translate-y-1/3"
            style={{ left: `${((badgePos.x + 1) / 8) * 100}%`, top: `${(badgePos.y / 8) * 100}%` }}
          >
            {badge.content}
          </div>
        </div>
      )}
    </div>
  )
}
