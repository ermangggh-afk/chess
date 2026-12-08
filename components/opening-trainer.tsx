'use client'

import { useEffect, useMemo, useState } from 'react'
import { Chess, type Move, type Square } from 'chess.js'
import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, Lightbulb, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ChessBoard } from '@/components/chess-board'
import { MoveList } from '@/components/move-list'
import { OpeningList } from '@/components/opening-list'
import { openings, type Opening } from '@/lib/openings'
import { cn } from '@/lib/utils'

type Mode = 'learn' | 'practice'
type Feedback = { kind: 'correct' | 'wrong' | 'info'; text: string } | null

function buildGame(opening: Opening, ply: number) {
  const game = new Chess()
  for (let i = 0; i < ply; i++) game.move(opening.moves[i].san)
  return game
}

export function OpeningTrainer() {
  const [openingId, setOpeningId] = useState(openings[0].id)
  const [mode, setMode] = useState<Mode>('learn')
  const [ply, setPly] = useState(0)
  const [selected, setSelected] = useState<Square | null>(null)
  const [hint, setHint] = useState<Square[]>([])
  const [error, setError] = useState<Square | null>(null)
  const [feedback, setFeedback] = useState<Feedback>(null)
  const [mistakes, setMistakes] = useState(0)
  const [completed, setCompleted] = useState<string[]>([])

  const opening = openings.find((o) => o.id === openingId) ?? openings[0]
  const total = opening.moves.length
  const game = useMemo(() => buildGame(opening, ply), [opening, ply])
  const lastMove = game.history({ verbose: true }).at(-1) ?? null
  const isUserPly = (i: number) => (opening.side === 'w' ? i % 2 === 0 : i % 2 === 1)
  const finished = ply >= total
  const userTurn = mode === 'practice' && !finished && isUserPly(ply)

  const targets = useMemo(
    () => (selected ? game.moves({ square: selected, verbose: true }).map((m) => m.to) : []),
    [game, selected],
  )

  function reset(nextMode: Mode = mode, nextOpening = openingId) {
    setMode(nextMode)
    setOpeningId(nextOpening)
    setPly(0)
    setSelected(null)
    setHint([])
    setError(null)
    setMistakes(0)
    setFeedback(
      nextMode === 'practice'
        ? { kind: 'info', text: 'Сыграйте ходы дебюта по памяти. Нажмите на фигуру, затем на поле.' }
        : null,
    )
  }

  useEffect(() => {
    if (mode !== 'practice' || finished || isUserPly(ply)) return
    const timer = setTimeout(() => {
      const reply = opening.moves[ply]
      setFeedback((prev) => ({
        kind: 'info',
        text: `${prev?.kind === 'correct' ? prev.text + ' ' : ''}Соперник ответил ${reply.san}: ${reply.comment}`,
      }))
      setPly((p) => p + 1)
    }, 600)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, ply, finished, opening.id])

  useEffect(() => {
    if (mode === 'practice' && finished) {
      setFeedback({
        kind: 'correct',
        text:
          mistakes === 0
            ? 'Безупречно! Вы сыграли весь дебют без ошибок.'
            : `Дебют пройден. Ошибок: ${mistakes}. Попробуйте ещё раз без ошибок.`,
      })
      setCompleted((prev) => (prev.includes(opening.id) ? prev : [...prev, opening.id]))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, finished])

  useEffect(() => {
    if (mode !== 'learn') return
    function onKey(e: KeyboardEvent) {
      if (e.key === 'ArrowRight') setPly((p) => Math.min(p + 1, total))
      if (e.key === 'ArrowLeft') setPly((p) => Math.max(p - 1, 0))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mode, total])

  function attempt(move: Move) {
    setSelected(null)
    setHint([])
    const expected = opening.moves[ply]
    if (move.san === expected.san) {
      setError(null)
      setFeedback({ kind: 'correct', text: `Верно: ${move.san}. ${expected.comment}` })
      setPly((p) => p + 1)
    } else {
      setMistakes((m) => m + 1)
      setError(move.to)
      setFeedback({ kind: 'wrong', text: `${move.san} — не по теории этого дебюта. Попробуйте ещё раз.` })
    }
  }

  function handleSquare(square: Square) {
    if (!userTurn) return
    setError(null)
    if (selected) {
      if (square === selected) return setSelected(null)
      const legal = game.moves({ square: selected, verbose: true }).find((m) => m.to === square)
      if (legal) return attempt(legal)
    }
    const piece = game.get(square)
    setSelected(piece && piece.color === game.turn() ? square : null)
  }

  function showHint() {
    if (!userTurn) return
    const probe = new Chess(game.fen())
    const move = probe.move(opening.moves[ply].san)
    setMistakes((m) => m + 1)
    setHint([move.from, move.to])
    setFeedback({ kind: 'info', text: `Подсказка: ${move.san}. ${opening.moves[ply].comment}` })
  }

  const currentComment = ply > 0 ? opening.moves[ply - 1] : null

  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
      <OpeningList
        openings={openings}
        activeId={opening.id}
        completed={completed}
        onSelect={(id) => reset(mode, id)}
      />

      <section aria-label="Доска" className="flex w-full flex-col gap-3 lg:max-w-[min(560px,calc(100vh-10rem))]">
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className="font-mono text-muted-foreground">
            {opening.side === 'w' ? 'Вы играете белыми' : 'Вы играете чёрными'}
          </span>
          <span className="font-mono text-muted-foreground">
            {'Ход '}
            {Math.min(ply, total)}/{total}
          </span>
        </div>
        <ChessBoard
          game={game}
          orientation={opening.side}
          selected={selected}
          targets={targets}
          lastMove={lastMove ? { from: lastMove.from, to: lastMove.to } : null}
          hint={hint}
          error={error}
          interactive={userTurn}
          onSquareClick={handleSquare}
        />
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
          <div
            className="h-full rounded-full bg-primary transition-all duration-300"
            style={{ width: `${(Math.min(ply, total) / total) * 100}%` }}
          />
        </div>
      </section>

      <section aria-label="Панель обучения" className="flex w-full flex-col gap-4 lg:max-w-sm">
        <header className="flex flex-col gap-2">
          <div className="flex items-center gap-2 font-mono text-xs text-muted-foreground">
            <span className="rounded bg-secondary px-1.5 py-0.5 text-secondary-foreground">{opening.eco}</span>
            <span>{opening.level}</span>
          </div>
          <h2 className="text-2xl font-semibold text-balance">{opening.name}</h2>
          <p className="text-sm leading-relaxed text-muted-foreground text-pretty">{opening.summary}</p>
        </header>

        <div role="tablist" aria-label="Режим" className="grid grid-cols-2 gap-1 rounded-lg bg-secondary p-1">
          {(
            [
              ['learn', 'Изучение'],
              ['practice', 'Тренировка'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              role="tab"
              type="button"
              aria-selected={mode === value}
              onClick={() => reset(value)}
              className={cn(
                'rounded-md px-3 py-2 text-sm font-medium transition-colors',
                mode === value
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {mode === 'learn' ? (
          <>
            <div aria-live="polite" className="min-h-24 rounded-lg border border-border bg-card p-4">
              {currentComment ? (
                <>
                  <p className="font-mono text-lg font-semibold text-accent">
                    {Math.ceil(ply / 2)}
                    {ply % 2 === 1 ? '. ' : '... '}
                    {currentComment.san}
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-pretty">{currentComment.comment}</p>
                </>
              ) : (
                <p className="text-sm leading-relaxed text-muted-foreground">
                  Начальная позиция. Нажимайте «вперёд» или стрелку на клавиатуре, чтобы пройти дебют ход за ходом.
                </p>
              )}
            </div>
            <div className="grid grid-cols-4 gap-2">
              <Button variant="secondary" size="lg" onClick={() => setPly(0)} disabled={ply === 0} aria-label="В начало">
                <ChevronFirst />
              </Button>
              <Button variant="secondary" size="lg" onClick={() => setPly((p) => p - 1)} disabled={ply === 0} aria-label="Назад">
                <ChevronLeft />
              </Button>
              <Button size="lg" onClick={() => setPly((p) => p + 1)} disabled={finished} aria-label="Вперёд">
                <ChevronRight />
              </Button>
              <Button variant="secondary" size="lg" onClick={() => setPly(total)} disabled={finished} aria-label="В конец">
                <ChevronLast />
              </Button>
            </div>
          </>
        ) : (
          <>
            <div
              aria-live="polite"
              className={cn(
                'min-h-24 rounded-lg border bg-card p-4 text-sm leading-relaxed text-pretty',
                feedback?.kind === 'correct' && 'border-primary',
                feedback?.kind === 'wrong' && 'border-destructive',
                (!feedback || feedback.kind === 'info') && 'border-border',
              )}
            >
              <p className="mb-1 font-mono text-xs text-muted-foreground">
                {finished ? 'Готово' : userTurn ? 'Ваш ход' : 'Ход соперника…'}
                {' · ошибок: '}
                {mistakes}
              </p>
              <p>{feedback?.text}</p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" size="lg" onClick={showHint} disabled={!userTurn}>
                <Lightbulb />
                Подсказка
              </Button>
              <Button variant="secondary" size="lg" onClick={() => reset('practice')}>
                <RotateCcw />
                Заново
              </Button>
            </div>
          </>
        )}

        <MoveList
          moves={opening.moves}
          ply={ply}
          hideFuture={mode === 'practice'}
          onJump={mode === 'learn' ? setPly : undefined}
        />
      </section>
    </div>
  )
}
