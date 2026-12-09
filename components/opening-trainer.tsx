"use client"
import { useEffect, useMemo, useRef, useState } from "react"
import { Chess, type Move, type Square } from "chess.js"
import { Bot, ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, Flame, Lightbulb, RotateCcw, ShieldAlert, Target, Undo2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ChessBoard, type BoardArrow } from "@/components/chess-board"
import { MoveList } from "@/components/move-list"
import { OpeningList } from "@/components/opening-list"
import { Engine } from "@/lib/engine"
import { openings, type Opening } from "@/lib/openings"
import { cn } from "@/lib/utils"

type Mode = "learn" | "practice" | "spar"
type Feedback = { kind: "correct" | "wrong" | "info"; text: string } | null

function buildGame(opening: Opening, ply: number) {
  const game = new Chess()
  for (let i = 0; i < ply; i++) game.move(opening.moves[i].san)
  return game
}

export function OpeningTrainer({ initialOpeningId, initialMode }: { initialOpeningId?: string; initialMode?: Mode } = {}) {
  const [openingId, setOpeningId] = useState(() => initialOpeningId && openings.some(o => o.id === initialOpeningId) ? initialOpeningId : openings[0].id)
  const [mode, setMode] = useState<Mode>(initialMode ?? "learn")
  const [ply, setPly] = useState(0)
  const [selected, setSelected] = useState<Square | null>(null)
  const [hint, setHint] = useState<Square[]>([])
  const [error, setError] = useState<Square | null>(null)
  const [feedback, setFeedback] = useState<Feedback>(null)
  const [mistakes, setMistakes] = useState(0)
  const [moveStreak, setMoveStreak] = useState(0)
  const [wrongStreakOnMove, setWrongStreakOnMove] = useState(0)
  const [completed, setCompleted] = useState<string[]>([])
  const [mastered, setMastered] = useState<string[]>([])
  const [sparFen, setSparFen] = useState<string | null>(null)
  const [sparHistory, setSparHistory] = useState<string[]>([])
  const [botThinking, setBotThinking] = useState(false)
  const engineRef = useRef<Engine | null>(null)

  useEffect(() => {
    try {
      const c = JSON.parse(localStorage.getItem("chess_openings_completed") || "[]")
      const m = JSON.parse(localStorage.getItem("chess_openings_mastered") || "[]")
      if (Array.isArray(c)) setCompleted(c)
      if (Array.isArray(m)) setMastered(m)
    } catch {}
  }, [])

  const opening = openings.find((o) => o.id === openingId) ?? openings[0]
  const total = opening.moves.length
  const theoryGame = useMemo(() => buildGame(opening, ply), [opening, ply])
  const game = useMemo(() => (mode === "spar" && sparFen ? new Chess(sparFen) : theoryGame), [mode, sparFen, theoryGame])

  const lastMove = useMemo(() => {
    if (mode === "spar" && sparHistory.length > 0 && sparFen) {
      const prev = new Chess(sparHistory[sparHistory.length - 1])
      const currBoard = sparFen.split(" ")[0]
      for (const m of prev.moves({ verbose: true })) {
        const test = new Chess(prev.fen())
        test.move(m)
        if (test.fen().split(" ")[0] === currBoard) return { from: m.from, to: m.to }
      }
      return null
    }
    const lm = theoryGame.history({ verbose: true }).at(-1)
    return lm ? { from: lm.from, to: lm.to } : null
  }, [mode, sparFen, sparHistory, theoryGame])

  const isUserPly = (i: number) => (opening.side === "w" ? i % 2 === 0 : i % 2 === 1)
  const finished = mode !== "spar" && ply >= total
  const userTurn = mode === "practice" ? !finished && isUserPly(ply) : mode === "spar" ? !botThinking && !game.isGameOver() && game.turn() === opening.side : false

  const arrows: BoardArrow[] = useMemo(() => {
    if (hint.length === 2) return [{ from: hint[0], to: hint[1], color: "#22c55e" }]
    if (mode === "learn" && ply < total) {
      const probe = new Chess(theoryGame.fen())
      const next = probe.move(opening.moves[ply].san)
      if (next) return [{ from: next.from, to: next.to, color: "rgba(130, 180, 70, 0.7)" }]
    }
    return []
  }, [hint, mode, ply, total, theoryGame, opening.moves])

  const targets = useMemo(() => (selected ? game.moves({ square: selected, verbose: true }).map((m) => m.to) : []), [game, selected])

  function stopEngine() {
    if (engineRef.current) { engineRef.current.terminate(); engineRef.current = null }
    setBotThinking(false)
  }
  useEffect(() => () => stopEngine(), [])

  function reset(nextMode: Mode = mode, nextOpening = openingId) {
    stopEngine(); setMode(nextMode); setOpeningId(nextOpening)
    if (nextMode !== "spar") { setPly(0); setSparFen(null); setSparHistory([]) }
    setSelected(null); setHint([]); setError(null); setMistakes(0); setMoveStreak(0); setWrongStreakOnMove(0)
    setFeedback(nextMode === "practice" ? { kind: "info", text: "Сыграйте ходы дебюта по памяти." } : null)
  }

  function startSparring() {
    stopEngine()
    setMode("spar"); setSparFen(buildGame(opening, ply).fen()); setSparHistory([])
    setSelected(null); setHint([]); setError(null)
    setFeedback({ kind: "info", text: "Свободная игра против Stockfish 19! Примените идеи дебюта." })
  }

  useEffect(() => {
    if (mode !== "spar" || !sparFen) return
    const current = new Chess(sparFen)
    if (current.isGameOver() || current.turn() === opening.side) return
    let cancelled = false
    setBotThinking(true)
    ;(async () => {
      try {
        if (!engineRef.current) {
          const eng = new Engine()
          await eng.init(1)
          engineRef.current = eng
        }
        const ev = await engineRef.current.evaluate(current.fen(), 11)
        if (cancelled) return
        const best = ev.best
        if (best && best.length >= 4) {
          const nextGame = new Chess(current.fen())
          const move = nextGame.move({
            from: best.slice(0, 2) as Square,
            to: best.slice(2, 4) as Square,
            promotion: (best[4] as "q" | "r" | "b" | "n") || "q",
          })
          if (move) {
            setSparHistory((h) => [...h, current.fen()])
            setSparFen(nextGame.fen())
            setFeedback(
              nextGame.isGameOver()
                ? { kind: "info", text: nextGame.isCheckmate() ? "Мат! Партия завершена." : "Ничья!" }
                : { kind: "info", text: `Движок ответил ${move.san}. Ваш ход!` }
            )
          }
        }
      } catch (err: any) {
        if (!cancelled) {
          setFeedback({
            kind: "wrong",
            text: `Ошибка движка: ${err?.message || "не удалось выполнить ход"}. Попробуйте нажать «Отменить» или «К теории».`,
          })
        }
      } finally {
        if (!cancelled) setBotThinking(false)
      }
    })()
    return () => { cancelled = true }
  }, [mode, sparFen, opening.side])
  useEffect(() => {
    if (mode !== "practice" || finished || isUserPly(ply)) return
    const timer = setTimeout(() => {
      const reply = opening.moves[ply]
      setFeedback((prev) => ({ kind: "info", text: `${prev?.kind === "correct" ? prev.text + " " : ""}Соперник ответил ${reply.san}: ${reply.comment}` }))
      setPly((p) => p + 1)
    }, 550)
    return () => clearTimeout(timer)
  }, [mode, ply, finished, opening.id])

  useEffect(() => {
    if (mode === "practice" && finished) {
      const clean = mistakes === 0
      setFeedback({ kind: "correct", text: clean ? "Безупречно! Вы освоили дебют на 100% без ошибок." : `Дебют пройден. Ошибок: ${mistakes}. Попробуйте чисто без ошибок!` })
      setCompleted((prev) => {
        const next = prev.includes(opening.id) ? prev : [...prev, opening.id]
        try { localStorage.setItem("chess_openings_completed", JSON.stringify(next)) } catch {}
        return next
      })
      if (clean) {
        setMastered((prev) => {
          const next = prev.includes(opening.id) ? prev : [...prev, opening.id]
          try { localStorage.setItem("chess_openings_mastered", JSON.stringify(next)) } catch {}
          return next
        })
      }
    }
  }, [mode, finished])

  useEffect(() => {
    if (mode !== "learn") return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setPly((p) => Math.min(p + 1, total))
      if (e.key === "ArrowLeft") setPly((p) => Math.max(p - 1, 0))
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [mode, total])

  function attempt(move: Move) {
    setSelected(null); setHint([])
    if (mode === "spar" && sparFen) {
      const nextGame = new Chess(sparFen)
      const played = nextGame.move(move)
      if (played) {
        setSparHistory((h) => [...h, sparFen]); setSparFen(nextGame.fen())
        setFeedback(nextGame.isGameOver() ? { kind: "correct", text: nextGame.isCheckmate() ? "Победа! Вы поставили мат движку!" : "Ничья." } : { kind: "info", text: `Ваш ход: ${played.san}. Stockfish думает…` })
      }
      return
    }
    const expected = opening.moves[ply]
    if (move.san === expected.san) {
      setError(null); setWrongStreakOnMove(0); setMoveStreak((s) => s + 1)
      setFeedback({ kind: "correct", text: `Верно: ${move.san}. ${expected.comment}` })
      setPly((p) => p + 1)
    } else {
      const nextWrong = wrongStreakOnMove + 1
      setMistakes((m) => m + 1); setMoveStreak(0); setWrongStreakOnMove(nextWrong); setError(move.to)
      if (nextWrong >= 2) {
        const rightMove = new Chess(game.fen()).move(expected.san)
        if (rightMove) setHint([rightMove.from, rightMove.to])
        setFeedback({ kind: "wrong", text: `${move.san} — не по теории. Подсказка показана стрелкой: ${expected.san}.` })
      } else {
        setFeedback({ kind: "wrong", text: `${move.san} — не по теории этого дебюта. Попробуйте ещё раз.` })
      }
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
    if (mode !== "practice" || !userTurn) return
    const move = new Chess(game.fen()).move(opening.moves[ply].san)
    setMistakes((m) => m + 1); setMoveStreak(0); setHint([move.from, move.to])
    setFeedback({ kind: "info", text: `Подсказка: ${move.san}. ${opening.moves[ply].comment}` })
  }

  function undoSparMove() {
    if (mode !== "spar" || sparHistory.length === 0 || botThinking) return
    let idx = sparHistory.length - 1
    while (idx > 0 && new Chess(sparHistory[idx]).turn() !== opening.side) idx--
    setSparFen(sparHistory[idx]); setSparHistory((h) => h.slice(0, idx)); setSelected(null)
    setFeedback({ kind: "info", text: "Ход отменён. Ваш ход." })
  }

  const currentComment = ply > 0 ? opening.moves[ply - 1] : null
  const userMovesCount = Math.ceil(total / 2)
  const practiceAccuracy = mode === "practice" && ply > 0 ? Math.max(0, Math.round(((Math.ceil(ply / 2) - mistakes) / Math.max(1, Math.ceil(ply / 2))) * 100)) : 100

  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
      <OpeningList openings={openings} activeId={opening.id} completed={completed} mastered={mastered} onSelect={(id) => reset(mode === "spar" ? "learn" : mode, id)} />
      <section aria-label="Доска" className="flex w-full flex-col gap-3 lg:max-w-[min(560px,calc(100vh-10rem))]">
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className="font-mono text-muted-foreground">{opening.side === "w" ? "Вы играете белыми" : "Вы играете чёрными"}</span>
          <div className="flex items-center gap-3 font-mono text-xs text-muted-foreground">
            {mode === "practice" && moveStreak > 1 && (<span className="flex items-center gap-1 text-amber-400"><Flame className="size-3.5" />{moveStreak} подряд</span>)}
            <span>{mode === "spar" ? "Спарринг с ИИ" : `Ход ${Math.min(ply, total)}/${total}`}</span>
          </div>
        </div>
        <ChessBoard game={game} orientation={opening.side} selected={selected} targets={targets} lastMove={lastMove} arrows={arrows} hint={hint} error={error} interactive={userTurn} onSquareClick={handleSquare} />
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
          <div className="h-full rounded-full bg-primary transition-all duration-300" style={{ width: `${mode === "spar" ? 100 : (Math.min(ply, total) / total) * 100}%` }} />
        </div>
      </section>
      <section aria-label="Панель обучения" className="flex w-full flex-col gap-4 lg:max-w-sm">
        <header className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2 font-mono text-xs text-muted-foreground">
            <div className="flex items-center gap-2"><span className="rounded bg-secondary px-1.5 py-0.5 text-secondary-foreground">{opening.eco}</span><span>{opening.level}</span></div>
            <span>{userMovesCount} ходов за вас</span>
          </div>
          <h2 className="text-2xl font-semibold text-balance">{opening.name}</h2>
          <p className="text-sm leading-relaxed text-muted-foreground text-pretty">{opening.summary}</p>
        </header>
        <div role="tablist" aria-label="Режим" className="grid grid-cols-3 gap-1 rounded-lg bg-secondary p-1">
          {([["learn", "Изучение"], ["practice", "Тренировка"], ["spar", "С движком"]] as const).map(([value, label]) => (
            <button key={value} role="tab" type="button" aria-selected={mode === value} onClick={() => (value === "spar" ? startSparring() : reset(value))} className={cn("rounded-md px-2 py-2 text-xs font-medium transition-colors sm:text-sm", mode === value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
              {label}
            </button>
          ))}
        </div>
        {mode === "learn" && (
          <>
            <div aria-live="polite" className="min-h-24 rounded-lg border border-border bg-card p-4">
              {currentComment ? (<><p className="font-mono text-lg font-semibold text-accent">{Math.ceil(ply / 2)}{ply % 2 === 1 ? ". " : "... "}{currentComment.san}</p><p className="mt-1 text-sm leading-relaxed text-pretty">{currentComment.comment}</p></>) : (<p className="text-sm leading-relaxed text-muted-foreground">Начальная позиция. Стрелка подсказывает следующий ход теории.</p>)}
            </div>
            <div className="grid grid-cols-4 gap-2">
              <Button variant="secondary" size="lg" onClick={() => setPly(0)} disabled={ply === 0} aria-label="В начало"><ChevronFirst /></Button>
              <Button variant="secondary" size="lg" onClick={() => setPly((p) => p - 1)} disabled={ply === 0} aria-label="Назад"><ChevronLeft /></Button>
              <Button size="lg" onClick={() => setPly((p) => p + 1)} disabled={finished} aria-label="Вперёд"><ChevronRight /></Button>
              <Button variant="secondary" size="lg" onClick={() => setPly(total)} disabled={finished} aria-label="В конец"><ChevronLast /></Button>
            </div>
            {(opening.plan || opening.trap) && (
              <div className="flex flex-col gap-2 rounded-lg border border-border bg-card/60 p-3 text-xs leading-relaxed">
                {opening.plan && (<div className="flex items-start gap-2"><Target className="mt-0.5 size-4 shrink-0 text-emerald-400" /><div><span className="font-semibold text-foreground">План: </span><span className="text-muted-foreground">{opening.plan}</span></div></div>)}
                {opening.trap && (<div className="flex items-start gap-2"><ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-400" /><div><span className="font-semibold text-foreground">Ловушка: </span><span className="text-muted-foreground">{opening.trap}</span></div></div>)}
              </div>
            )}
            {finished && (<div className="grid grid-cols-2 gap-2"><Button onClick={() => reset("practice")} className="w-full">Тренировка</Button><Button variant="secondary" onClick={startSparring} className="w-full"><Bot className="mr-1.5 size-4" />С ИИ</Button></div>)}
          </>
        )}
        {mode === "practice" && (
          <>
            <div aria-live="polite" className={cn("min-h-24 rounded-lg border bg-card p-4 text-sm leading-relaxed text-pretty", feedback?.kind === "correct" && "border-primary", feedback?.kind === "wrong" && "border-destructive", (!feedback || feedback.kind === "info") && "border-border")}>
              <div className="mb-1 flex items-center justify-between font-mono text-xs text-muted-foreground"><span>{finished ? "Готово" : userTurn ? "Ваш ход" : "Ход соперника…"}</span><span>Точность: {practiceAccuracy}% · ошибок: {mistakes}</span></div>
              <p>{feedback?.text}</p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" size="lg" onClick={showHint} disabled={!userTurn}><Lightbulb className="mr-1.5 size-4" />Подсказка</Button>
              <Button variant="secondary" size="lg" onClick={() => reset("practice")}><RotateCcw className="mr-1.5 size-4" />Заново</Button>
            </div>
            {finished && (<Button onClick={startSparring} className="w-full"><Bot className="mr-1.5 size-4" />Доиграть против Stockfish</Button>)}
          </>
        )}
        {mode === "spar" && (
          <>
            <div aria-live="polite" className="min-h-24 rounded-lg border border-primary/50 bg-card p-4 text-sm">
              <p className="mb-1 font-mono text-xs text-muted-foreground">{botThinking ? "Stockfish 19 думает…" : game.isGameOver() ? "Партия окончена" : "Ваш ход"}</p>
              <p className="leading-relaxed">{feedback?.text}</p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" size="lg" onClick={undoSparMove} disabled={botThinking || sparHistory.length === 0}><Undo2 className="mr-1.5 size-4" />Отменить</Button>
              <Button variant="secondary" size="lg" onClick={() => reset("learn")}><RotateCcw className="mr-1.5 size-4" />К теории</Button>
            </div>
          </>
        )}
        {mode !== "spar" && (<MoveList moves={opening.moves} ply={ply} hideFuture={mode === "practice"} onJump={mode === "learn" ? setPly : undefined} />)}
      </section>
    </div>
  )
}
