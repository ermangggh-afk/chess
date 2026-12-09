'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Chess, type Color, type Square } from 'chess.js'
import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, FlipVertical2, Bot, Crosshair, Download, Flame, History, Maximize2, Minimize2, Pause, Play, RotateCcw, Search, Share2, Trash2, Volume2, VolumeX, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ChessBoard, type BoardArrow } from '@/components/chess-board'
import { Engine } from '@/lib/engine'
import { openings } from '@/lib/openings'
import {
  CLASSIFICATION_META,
  CLASSIFICATION_ORDER,
  SAMPLE_PGN,
  classifyGame, buildCoachSummary, exportAnnotatedPgn, fetchOpeningInfo, gameRating, phaseAccuracy,
  describeMove,
  formatScore,
  parsePgn,
  playerAccuracy,
  whiteWinPct,
  type AnalyzedMove,
  type Classification,
  type ParsedGame,
  type PositionEval,
} from '@/lib/analysis'
import { cn } from '@/lib/utils'

const DEPTHS = [
  [10, 'Быстро · ~5 сек'],
  [14, 'Точно · ~15 сек'],
  [18, 'Максимум · ~40 сек'],
] as const
const GLYPH: Record<Classification, string> = {
  brilliant: '!!',
  great: '!',
  best: '★',
  excellent: '✓',
  good: '✓',
  book: '♗',
  inaccuracy: '?!',
  mistake: '?',
  miss: '✕',
  blunder: '??',
}

type Step = { label: string; fen: string; from: Square; to: Square }

function pvSteps(fen: string, pv?: string[]): Step[] {
  if (!pv) return []
  const g = new Chess(fen)
  const steps: Step[] = []
  for (const uci of pv) {
    try {
      const num = g.moveNumber()
      const white = g.turn() === 'w'
      const m = g.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
      const label = white ? `${num}.${m.san}` : steps.length === 0 ? `${num}...${m.san}` : m.san
      steps.push({ label, fen: g.fen(), from: m.from, to: m.to })
    } catch {
      break
    }
  }
  return steps
}

type Variation = { fen: string; from: Square; to: Square }

type Review = { game: ParsedGame; evals: PositionEval[]; moves: AnalyzedMove[]; eco?: string; openingName?: string }
type SavedReview = { id: string; date: string; title: string; summary: string; orient: Color; review: Review }
const HISTORY_KEY = "chess_review_history_v1"
type RemoteGame = { id: string; title: string; result: string; pgn: string; userColor: Color }
function playTone(t:string){try{const C=window.AudioContext||(window as any).webkitAudioContext;if(!C)return;const x=new C(),o=x.createOscillator(),gn=x.createGain();o.connect(gn);gn.connect(x.destination);const n=x.currentTime;o.frequency.setValueAtTime(t==="error"?170:t==="check"?660:t==="capture"?220:320,n);gn.gain.setValueAtTime(0.12,n);gn.gain.exponentialRampToValueAtTime(0.001,n+0.12);o.start(n);o.stop(n+0.12)}catch{}}

function Badge({ cls, size = 22 }: { cls: Classification; size?: number }) {
  return (
    <span
      className="flex items-center justify-center rounded-full font-mono font-bold leading-none text-black shadow"
      style={{ width: size, height: size, fontSize: size * 0.5, background: CLASSIFICATION_META[cls].color }}
    >
      {GLYPH[cls]}
    </span>
  )
}

function EvalGraph({ evals, moves, ply, onSelect }: { evals: PositionEval[]; moves: AnalyzedMove[]; ply: number; onSelect: (p: number) => void }) {
  const n = evals.length - 1
  const pts = evals.map((e, i) => [(i / Math.max(n, 1)) * 100, 100 - whiteWinPct(e.score)])
  const line = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      role="img"
      aria-label="График оценки"
      className="h-20 w-full touch-none rounded-lg bg-[#2a2f2b]"
      onPointerDown={(e) => {
        const r = e.currentTarget.getBoundingClientRect()
        onSelect(Math.round(((e.clientX - r.left) / r.width) * n))
      }}
    >
      <polygon points={`0,100 ${line} 100,100`} fill="#ece9d8" />
      <line x1="0" x2="100" y1="50" y2="50" stroke="#888" strokeWidth="0.5" vectorEffect="non-scaling-stroke" />
      {moves.map((m, i) => ["brilliant", "blunder", "mistake"].includes(m.classification) ? <circle key={i} cx={pts[i + 1][0]} cy={pts[i + 1][1]} r="2.2" fill={CLASSIFICATION_META[m.classification].color} /> : null)}
      <line x1={pts[ply][0]} x2={pts[ply][0]} y1="0" y2="100" stroke="var(--accent)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

export function GameAnalyzer({ onTrainOpening }: { onTrainOpening?: (openingId: string) => void } = {}) {
  const [pgn, setPgn] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [review, setReview] = useState<Review | null>(null)
  const pushedReviewHistoryRef = useRef(false)
  const [ply, setPly] = useState(0)
  const [orientation, setOrientation] = useState<Color>('w')
  const [depth, setDepth] = useState<number>(14)
  const [variation, setVariation] = useState<Variation | null>(null)
const [platform, setPlatform] = useState<"chesscom"|"lichess">("chesscom")
const [username, setUsername] = useState(() => {
    if (typeof window === "undefined") return "";
    try { return localStorage.getItem("chess_analyzer_user_chesscom") || ""; } catch { return ""; }
  })
const [fetching, setFetching] = useState(false)
const [gamesList, setGamesList] = useState<RemoteGame[]>([])
const [soundOn, setSoundOn] = useState(true)
const [autoPlay, setAutoPlay] = useState(false)
const [retryMode, setRetryMode] = useState(false)
const [retrySel, setRetrySel] = useState<Square|null>(null)
const [retryOk, setRetryOk] = useState<"idle"|"wrong"|"solved">("idle")
const [vsBot, setVsBot] = useState(false)
const [botFen, setBotFen] = useState<string|null>(null)
const [botSel, setBotSel] = useState<Square|null>(null)
const [botThinking, setBotThinking] = useState(false)
const botEngineRef = useRef<Engine|null>(null)
const [threatArrow, setThreatArrow] = useState<BoardArrow | null>(null)
const [threatLoading, setThreatLoading] = useState(false)
const [focusBoard, setFocusBoard] = useState(false)
const [shared, setShared] = useState(false)
const [history, setHistory] = useState<SavedReview[]>([])
const prefColor = useRef<Color>("w")
  const touchX = useRef<number | null>(null)
  const engineRef = useRef<Engine | null>(null)
  const stopRef = useRef(false)
  const stripRef = useRef<HTMLDivElement>(null)

  useEffect(()=>{try{const raw=localStorage.getItem(HISTORY_KEY);if(raw)setHistory(JSON.parse(raw));}catch{}return()=>{engineRef.current?.terminate();botEngineRef.current?.terminate();};},[])
  const total = review?.moves.length ?? 0;
useEffect(()=>{setVariation(null);setRetrySel(null);setRetryOk("idle");setThreatArrow(null)},[ply,retryMode])
useEffect(()=>{if(!autoPlay||!review)return;if(ply>=total){setAutoPlay(false);return;}const id=setInterval(()=>setPly(p=>{if(p+1>=total)setAutoPlay(false);return Math.min(p+1,total);}),1100);return()=>clearInterval(id)},[autoPlay,review,ply,total])

  
  useEffect(() => {
    if (!review) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setPly((p) => Math.min(p + 1, total))
      if (e.key === 'ArrowLeft') setPly((p) => Math.max(p - 1, 0))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [review, total])

  useEffect(() => {
    const el=stripRef.current?.querySelector("[data-current=\"true\"]") as HTMLElement|null;if(el&&stripRef.current)stripRef.current.scrollTo({left:el.offsetLeft-stripRef.current.clientWidth/2+el.clientWidth/2,behavior:"smooth"});if(review&&ply>0&&soundOn){const mv=review.moves[ply-1];if(mv)playTone(["blunder","mistake","miss"].includes(mv.classification)?"error":mv.move.san.includes("+")?"check":mv.move.captured?"capture":"move");}
  }, [ply])

  function cancel() {
    stopRef.current = true
    engineRef.current?.terminate()
    engineRef.current = null
    setBusy(false)
  }

  async function loadGames(){const u=username.trim();if(!u)return;try{localStorage.setItem("chess_analyzer_user_"+platform,u);}catch{}setFetching(true);setError(null);setGamesList([]);try{if(platform==="chesscom"){const ar=await fetch("https://api.chess.com/pub/player/"+encodeURIComponent(u.toLowerCase())+"/games/archives");if(!ar.ok)throw new Error("Игрок не найден");const ad=await ar.json();const gr=await fetch(ad.archives[ad.archives.length-1]);const gd=await gr.json();setGamesList((gd.games||[]).filter((x:any)=>x.pgn).slice(-15).reverse().map((x:any,i:number)=>({id:String(i),title:(x.white?.username||"W")+" vs "+(x.black?.username||"B"),result:(x.time_class||"")+" · "+(x.white?.username?.toLowerCase()===u.toLowerCase()?x.white?.result:x.black?.result),pgn:x.pgn,userColor:x.white?.username?.toLowerCase()===u.toLowerCase()?"w":"b"})));}else{const r=await fetch("https://lichess.org/api/games/user/"+encodeURIComponent(u)+"?max=15&pgnInJson=true",{headers:{Accept:"application/x-ndjson"}});if(!r.ok)throw new Error("Игрок не найден");const tx=await r.text();setGamesList(tx.trim().split("\n").filter(Boolean).map((l,i)=>{const x=JSON.parse(l);const w=x.players?.white?.user?.name||"W",b=x.players?.black?.user?.name||"B";return{id:String(i),title:w+" vs "+b,result:(x.speed||"")+" · "+(x.winner||(x.status||"")),pgn:x.pgn,userColor:w.toLowerCase()===u.toLowerCase()?"w":"b"};}));}}catch(e:any){setError(e?.message||"Ошибка загрузки")}finally{setFetching(false)}}
async function run(source = pgn, orient?: Color) {
    setError(null)
    let game: ParsedGame
    try {
      game = parsePgn(source)
    } catch {
      setError('Не удалось прочитать партию. Вставьте PGN целиком, вместе с ходами.')
      return
    }
    stopRef.current = false
    setBusy(true)
    setProgress(0)
    const engine = new Engine()
    engineRef.current = engine
    try {
      await engine.init(2)
      if(orient)prefColor.current=orient;const { bookLen, eco, name: openingName } = await fetchOpeningInfo(game);const evals: PositionEval[] = new Array(game.fens.length);
const maxW = depth >= 16 ? 2 : 3;
const workersCount = Math.min(maxW, Math.max(1, (typeof navigator !== "undefined" ? navigator.hardwareConcurrency || 2 : 2) - 1));
const pool = await Promise.all(Array.from({ length: workersCount }, async (_, idx) => {
  if (idx === 0) return engine;
  const e = new Engine();
  await e.init(2);
  return e;
}));
const cache = new Map<string, PositionEval>();
let cursor = 0, done = 0;
try {
  await Promise.all(pool.map(async (worker) => {
    while (true) {
      const i = cursor++;
      if (i >= game.fens.length) break;
      const f = game.fens[i];
      if (cache.has(f)) { evals[i] = cache.get(f)!; }
      else {
        const one = new Chess(f).moves().length <= 1;
        const prevEval = i > 0 ? evals[i - 1] : null;
        const decided = prevEval && (prevEval.mate !== null || Math.abs(prevEval.cp) >= 650);
        const d = one ? 1 : i < bookLen ? 2 : decided ? Math.min(depth, 10) : depth;
        const res = await worker.evaluate(f, d);
        cache.set(f, res);
        evals[i] = res;
      }
      done++;
      setProgress(done / game.fens.length);
    }
  }));
} finally {
  pool.slice(1).forEach((w) => w.terminate());
}
if (false) {
      for (let i = 0; i < game.fens.length; i++) {
        const one=new Chess(game.fens[i]).moves().length<=1;evals.push(await engine.evaluate(game.fens[i], i<bookLen||one?Math.min(6,depth):depth))
        if (stopRef.current) return
        setProgress((i + 1) / game.fens.length)
      }
      engine.terminate()
      engineRef.current = null
      }
const builtMoves=classifyGame(game,evals,bookLen);const revObj:Review={game,evals,moves:builtMoves,eco,openingName};setReview(revObj);try{const wAcc=playerAccuracy(builtMoves,"w")?.toFixed(1)??"—";const bAcc=playerAccuracy(builtMoves,"b")?.toFixed(1)??"—";const item:SavedReview={id:String(Date.now()),date:new Date().toLocaleDateString("ru-RU",{day:"2-digit",month:"2-digit"}),title:(game.headers.White??"Белые")+" — "+(game.headers.Black??"Чёрные"),summary:wAcc+"% / "+bAcc+"%",orient:orient??preferredColorRef.current,review:revObj};setHistory(prev=>{const next=[item,...prev.filter(x=>x.title!==item.title||x.summary!==item.summary)].slice(0,15);localStorage.setItem(HISTORY_KEY,JSON.stringify(next));return next;});}catch{}
      setPly(0)
      setOrientation(orient??prefColor.current);setRetryMode(false);setAutoPlay(false);setVsBot(false);setBotFen(null)
      setBusy(false)
    } catch {
      if (!stopRef.current) {
        setError('Движок не запустился. Попробуйте обновить страницу.')
        setBusy(false)
      }
    }
  }

  const current = review && ply > 0 ? review.moves[ply - 1] : null
  const fen = review?.game.fens[ply]
  const retryFen=retryMode&&ply>0?review?.game.fens[ply-1]:undefined;const activeFen=vsBot&&botFen?botFen:retryOk==="solved"?fen:retryFen??variation?.fen??fen;const board=useMemo(()=>new Chess(activeFen),[activeFen]);async function startBot(){if(!fen)return;setRetryMode(false);setAutoPlay(false);setVariation(null);setBotFen(fen);setBotSel(null);setVsBot(true);if(!botEngineRef.current){const eng=new Engine();await eng.init(1);botEngineRef.current=eng;}}async function handleBotSquare(sq:Square){if(!vsBot||!botFen||botThinking)return;const g2=new Chess(botFen);const pc=g2.get(sq);if(pc&&pc.color===g2.turn()){setBotSel(sq);return;}if(botSel){try{const mv=g2.move({from:botSel,to:sq,promotion:"q"});if(!mv)return;const nextF=g2.fen();setBotFen(nextF);setBotSel(null);if(soundOn)playTone(g2.isCheck()?"check":mv.captured?"capture":"move");if(g2.isGameOver())return;setBotThinking(true);if(!botEngineRef.current){const eng=new Engine();await eng.init(1);botEngineRef.current=eng;}const ev=await botEngineRef.current.evaluate(nextF,10);if(ev.best){const g3=new Chess(nextF);const bmv=g3.move({from:ev.best.slice(0,2),to:ev.best.slice(2,4),promotion:ev.best[4]??"q"});setBotFen(g3.fen());if(soundOn&&bmv)playTone(g3.isCheck()?"check":bmv.captured?"capture":"move");}}catch{}finally{setBotThinking(false);}}}async function showThreat() {
    if (threatArrow) { setThreatArrow(null); return; }
    if (!activeFen || threatLoading) return;
    setThreatLoading(true);
    try {
      const parts = activeFen.split(" ");
      parts[1] = parts[1] === "w" ? "b" : "w";
      parts[3] = "-";
      const nullFen = parts.join(" ");
      new Chess(nullFen);
      if (!botEngineRef.current) { const eng = new Engine(); await eng.init(1); botEngineRef.current = eng; }
      const ev = await botEngineRef.current.evaluate(nullFen, 10);
      if (ev.best && ev.best.length >= 4) {
        setThreatArrow({ from: ev.best.slice(0, 2) as Square, to: ev.best.slice(2, 4) as Square, color: "#f59e0b" });
      }
    } catch {} finally { setThreatLoading(false); }
  }
  async function shareReport() {
    if (!review) return;
    const wName = review.game.headers.White ?? "Белые";
    const bName = review.game.headers.Black ?? "Чёрные";
    const txt = `♟ Разбор партии: ${wName} — ${bName}\nТочность: ${acc("w")}% vs ${acc("b")}% (Рейтинг: ~${gameRating(moves, "w", game) ?? "—"} / ~${gameRating(moves, "b", game) ?? "—"})${openingName ? "\nДебют: " + (eco ? eco + " " : "") + openingName : ""}\nРазбор: https://chess-pi-one-21.vercel.app`;
    try {
      if (navigator.share) await navigator.share({ title: "Анализ шахматной партии", text: txt });
      else { await navigator.clipboard.writeText(txt); setShared(true); setTimeout(() => setShared(false), 2000); }
    } catch {}
  }
  function downloadPgn(){if(!review)return;const txt=exportAnnotatedPgn(review.game,review.moves);const blob=new Blob([txt],{type:"application/x-chess-pgn"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="analyzed-game.pgn";a.click();URL.revokeObjectURL(url);}
  const arrows: BoardArrow[] = useMemo(() => {
    if (!current?.bestUci) return []
    if (['best', 'great', 'brilliant', 'book'].includes(current.classification)) return []
    return [{ from: current.bestUci.slice(0, 2) as never, to: current.bestUci.slice(2, 4) as never, color: '#96bc4b' }]
  }, [current])

  useEffect(() => {
    if (!review) {
      pushedReviewHistoryRef.current = false;
      return;
    }
    if (!pushedReviewHistoryRef.current && typeof window !== "undefined") {
      try {
        window.history.pushState({ analyzerReview: true }, "");
        pushedReviewHistoryRef.current = true;
      } catch {}
    }
    const onPopState = () => {
      setReview(null);
      setVsBot(false);
      setBotFen(null);
      setAutoPlay(false);
      setRetryMode(false);
      setVariation(null);
      pushedReviewHistoryRef.current = false;
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [review]);

  if (!review) {
    return (
      <section className="flex w-full flex-col gap-3 md:max-w-xl">
        <div className="rounded-lg border border-border bg-card p-3"><p className="mb-2 text-xs text-muted-foreground">Загрузить партии по нику</p><div className="flex gap-1.5"><button type="button" onClick={()=>{setPlatform("chesscom");try{const saved=localStorage.getItem("chess_analyzer_user_chesscom");if(saved!==null)setUsername(saved);}catch{}}} className={cn("rounded px-2 py-1 text-xs",platform==="chesscom"?"bg-primary text-primary-foreground":"bg-secondary")}>Chess.com</button><button type="button" onClick={()=>{setPlatform("lichess");try{const saved=localStorage.getItem("chess_analyzer_user_lichess");if(saved!==null)setUsername(saved);}catch{}}} className={cn("rounded px-2 py-1 text-xs",platform==="lichess"?"bg-primary text-primary-foreground":"bg-secondary")}>Lichess</button><input value={username} onChange={e=>{const v=e.target.value;setUsername(v);try{localStorage.setItem("chess_analyzer_user_"+platform,v);}catch{}}} onKeyDown={e=>e.key==="Enter"&&loadGames()} placeholder="Никнейм..." className="min-w-0 flex-1 rounded border border-border bg-background px-2 py-1 text-sm"/><Button size="sm" onClick={loadGames} disabled={fetching}><Search className="size-4"/></Button></div>{gamesList.length>0&&(()=>{
    const wGames=gamesList.filter(x=>x.userColor==="w"), bGames=gamesList.filter(x=>x.userColor==="b");
    const wWins=wGames.filter(x=>x.result.includes("win")||x.result.includes("1-0")).length;
    const bWins=bGames.filter(x=>x.result.includes("win")||x.result.includes("0-1")).length;
    const ops:Record<string,number>={};
    gamesList.forEach(x=>{const m=x.pgn.match(/\[ECO "([^"]+)"\]/);if(m)ops[m[1]]=(ops[m[1]]||0)+1;});
    const topEco=Object.entries(ops).sort((a,b)=>b[1]-a[1])[0];
    return <div className="mt-2 grid grid-cols-3 gap-1 rounded bg-background/70 p-1.5 text-center text-[11px]">
      <div><div className="text-muted-foreground">Белыми</div><div className="font-mono font-semibold">{wGames.length?Math.round((wWins/wGames.length)*100):0}% ({wWins}/{wGames.length})</div></div>
      <div><div className="text-muted-foreground">Чёрными</div><div className="font-mono font-semibold">{bGames.length?Math.round((bWins/bGames.length)*100):0}% ({bWins}/{bGames.length})</div></div>
      <div><div className="text-muted-foreground">Топ ECO</div><div className="font-mono font-semibold text-accent">{topEco?topEco[0]+" ("+topEco[1]+")":"—"}</div></div>
    </div>;
  })()}
  {gamesList.length>0&&<div className="mt-2 flex max-h-40 flex-col gap-1 overflow-y-auto">{gamesList.map(gm=><button key={gm.id} type="button" onClick={()=>{setPgn(gm.pgn);run(gm.pgn,gm.userColor)}} className="flex justify-between rounded bg-secondary/70 px-2 py-1.5 text-left text-xs"><span className="truncate">{gm.title}</span><span className="ml-2 font-mono text-muted-foreground">{gm.result}</span></button>)}</div>}</div>
{history.length>0&&(<div className="rounded-lg border border-border bg-card p-3"><div className="mb-2 flex items-center justify-between"><span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><History className="size-3.5 text-accent"/> Недавние разборы ({history.length})</span><button type="button" onClick={()=>{setHistory([]);try{localStorage.removeItem(HISTORY_KEY);}catch{}}} className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-destructive"><Trash2 className="size-3"/> Очистить</button></div><div className="flex max-h-40 flex-col gap-1 overflow-y-auto pr-1">{history.map(h=><button key={h.id} type="button" onClick={()=>{setReview(h.review);setPly(0);setOrientation(h.orient);setRetryMode(false);setAutoPlay(false);setVsBot(false);}} className="flex items-center justify-between rounded bg-secondary/70 px-2.5 py-2 text-left text-xs hover:bg-secondary"><span className="truncate font-medium">{h.title}</span><span className="ml-2 shrink-0 font-mono text-[11px] text-accent">{h.summary} · {h.date}</span></button>)}</div></div>)}
<label htmlFor="pgn" className="text-sm text-muted-foreground">
          Вставьте PGN партии (из chess.com, lichess и т. д.)
        </label>
        <textarea
          id="pgn"
          value={pgn}
          onChange={(e) => setPgn(e.target.value)}
          disabled={busy}
          rows={8}
          placeholder="1. e4 e5 2. Nf3 Nc6 …"
          className="w-full rounded-lg border border-border bg-card p-3 font-mono text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <div role="radiogroup" aria-label="Глубина анализа" className="grid grid-cols-3 gap-1 rounded-lg bg-secondary p-1">
          {DEPTHS.map(([d, label]) => {
            const [title, est] = label.split(" · ");
            return (
              <button
                key={d}
                type="button"
                role="radio"
                aria-checked={depth === d}
                onClick={() => setDepth(d)}
                className={cn(
                  "flex flex-col items-center justify-center rounded-md px-2 py-2 text-xs font-medium transition-colors",
                  depth === d ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <span>{title}</span>
                <span className={cn("mt-0.5 font-mono text-[10px]", depth === d ? "text-primary-foreground/85" : "text-muted-foreground/80")}>
                  глубина {d} · {est}
                </span>
              </button>
            );
          })}
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {busy ? (
          <>
            <div className="h-2 w-full overflow-hidden rounded-full bg-secondary">
              <div className="h-full bg-primary transition-all" style={{ width: `${progress * 100}%` }} />
            </div>
            {(() => {
              const pct = Math.round(progress * 100);
              const totalPlies = Math.max(1, parsePgn(pgn)?.moves.length ?? 0);
              const donePlies = Math.min(totalPlies, Math.round(progress * totalPlies));
              const baseSec = depth <= 10 ? 5 : depth <= 14 ? 15 : 40;
              const estLeft = Math.max(1, Math.round(baseSec * (1 - progress)));
              return (
                <div className="flex items-center justify-between font-mono text-xs text-muted-foreground">
                  <span>Анализ (глубина {depth}): {pct}%{totalPlies > 0 ? ` · ход ${donePlies}/${totalPlies}` : ""}</span>
                  <span>~{estLeft} сек</span>
                </div>
              );
            })()}
            <Button variant="secondary" className="h-12" onClick={cancel}>
              <X /> Отмена
            </Button>
          </>
        ) : (
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <Button className="h-12 text-base" onClick={() => run()} disabled={!pgn.trim()}>
              <Play /> Анализировать
            </Button>
            <Button
              variant="secondary"
              className="h-12"
              onClick={() => {
                setPgn(SAMPLE_PGN)
                run(SAMPLE_PGN)
              }}
            >
              Пример
            </Button>
          </div>
        )}
      </section>
    )
  }

  const { game, evals, moves, eco, openingName } = review;const coach = buildCoachSummary(game, moves, evals);
const mistPlies=moves.map((m,i)=>({m,p:i+1})).filter(({m})=>m.move.color===orientation&&["inaccuracy","mistake","miss","blunder"].includes(m.classification)).map(({p})=>p);const nextMist=()=>{if(!mistPlies.length)return;setRetryMode(true);setAutoPlay(false);setPly(mistPlies.find(p=>p>ply)??mistPlies[0]);};
  const score = evals[ply].score
  const whitePct = whiteWinPct(score)
  const counts = (color: Color) => {
    const c = {} as Record<Classification, number>
    moves.filter((m) => m.move.color === color).forEach((m) => (c[m.classification] = (c[m.classification] ?? 0) + 1))
    return c
  }
  const cw = counts('w')
  const cb = counts('b')
  const strong = current && ['best', 'great', 'brilliant', 'book'].includes(current.classification)
  const betterLine = current && !strong ? pvSteps(game.fens[ply - 1], evals[ply - 1].pv) : []
  const nextLine = ply < total ? pvSteps(game.fens[ply], evals[ply].pv) : []
  const acc = (color: Color) => playerAccuracy(moves, color)?.toFixed(1) ?? '—'

  return (
    <div className="flex flex-col gap-4 pb-28 lg:flex-row lg:items-start">
      <section className="flex w-full flex-col gap-2 lg:max-w-[min(560px,calc(100vh-10rem))]">
        {(() => {
          const firstNonBookIdx = moves.findIndex((m) => m.classification !== "book");
          const departureMoveNum = firstNonBookIdx >= 0 ? Math.floor(firstNonBookIdx / 2) + 1 : null;
          const departureSide = firstNonBookIdx >= 0 ? (firstNonBookIdx % 2 === 0 ? "белые" : "чёрные") : null;
          let matchedOpening = openings.find((op) => {
            if (eco && op.eco === eco) return true;
            if (openingName && op.name.toLowerCase().includes(openingName.toLowerCase().split(":")[0].trim())) return true;
            return false;
          });
          if (!matchedOpening) {
            let bestScore = 0;
            for (const op of openings) {
              let k = 0;
              while (k < op.moves.length && k < moves.length && op.moves[k].san === moves[k].move.san) k++;
              if (k > bestScore) {
                bestScore = k;
                matchedOpening = op;
              }
            }
          }
          const displayOpening = openingName || matchedOpening?.name;
          if (!displayOpening && !matchedOpening) return null;
          return (
            <div className="flex flex-col gap-2 rounded-lg border border-border bg-secondary/60 p-2.5 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 leading-relaxed text-foreground">
                  {eco ? <span className="mr-1.5 font-mono font-semibold text-accent">{eco}</span> : null}
                  <span>
                    Вы сыграли <strong className="font-semibold">{displayOpening}</strong>
                    {departureMoveNum
                      ? ` и на ${departureMoveNum}-м ходу (${departureSide}) отошли от теории.`
                      : " — вся партия прошла по теории."}
                  </span>
                </div>
              </div>
              {matchedOpening && onTrainOpening && (
                <button
                  type="button"
                  onClick={() => onTrainOpening(matchedOpening!.id)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
                >
                  Потренировать этот дебют ({matchedOpening.name})
                </button>
              )}
            </div>
          );
        })()}
<div className="flex items-center justify-between text-xs">
          <span className="truncate font-medium">
            <span className="truncate"><span className="text-foreground font-medium">♔ Белые: {game.headers.White ?? 'Белые'}</span> <span className="text-muted-foreground">·</span> <span className="text-foreground font-medium">♚ Чёрные: {game.headers.Black ?? 'Чёрные'}</span></span>
          </span>
          <div className="flex items-center gap-2"><button type="button" onClick={showThreat} title="Показать угрозу соперника" className={cn("rounded p-0.5", threatArrow ? "text-amber-400" : "text-muted-foreground")}><Crosshair className={cn("size-4", threatLoading && "animate-spin")}/></button><button type="button" onClick={()=>setFocusBoard(f=>!f)} title="Режим фокуса" className="text-muted-foreground">{focusBoard?<Minimize2 className="size-4"/>:<Maximize2 className="size-4"/>}</button><button type="button" onClick={()=>setSoundOn(s=>!s)} title="Звук" className="text-muted-foreground">{soundOn?<Volume2 className="size-4"/>:<VolumeX className="size-4"/>}</button><span className="font-mono text-accent">{formatScore(score)}</span></div>
        </div>
        <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[#2a2f2b]" aria-hidden>
          <div
            className="h-full bg-[#ece9d8] transition-all duration-300"
            style={{ width: `${whitePct}%`, marginLeft: orientation === 'w' ? 0 : 'auto' }}
          />
        </div>
        <div
          className="touch-pan-y"
          onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
          onTouchEnd={(e) => {
            if (touchX.current === null) return
            const dx = e.changedTouches[0].clientX - touchX.current
            touchX.current = null
            if (Math.abs(dx) > 40) setPly((p) => Math.max(0, Math.min(total, p + (dx < 0 ? 1 : -1))))
          }}
        >
        <ChessBoard
          game={board}
          orientation={orientation}
          selected={vsBot?botSel:retrySel}
          targets={vsBot&&botSel?board.moves({square:botSel,verbose:true}).map(m=>m.to):retryMode&&retrySel&&retryOk!=="solved"?board.moves({square:retrySel,verbose:true}).map(m=>m.to):[]}
          lastMove={variation ? { from: variation.from, to: variation.to } : current ? { from: current.move.from, to: current.move.to } : null}
          hint={[]}
          error={null}
          interactive={vsBot|| (retryMode&&retryOk!=="solved")}
          onSquareClick={(sq)=>vsBot?handleBotSquare(sq):(()=>{if(!retryMode||!current||retryOk==="solved")return;const pc=board.get(sq);if(pc&&pc.color===board.turn()){setRetrySel(sq);setRetryOk("idle");return;}if(retrySel){if(retrySel===current.bestUci?.slice(0,2)&&sq===current.bestUci?.slice(2,4)){setRetryOk("solved");setRetrySel(null);if(soundOn)playTone("check");}else{setRetryOk("wrong");if(soundOn)playTone("error");}}})()}
          arrows={variation ? [] : arrows}
          badge={current && !variation ? { square: current.move.to, content: <Badge cls={current.classification} /> } : undefined}
        />
        </div>
        <EvalGraph evals={evals} moves={moves} ply={ply} onSelect={setPly} />
      </section>

      <section className={cn("flex w-full flex-col gap-3 lg:max-w-sm", focusBoard && "hidden lg:flex")}>
        <div aria-live="polite" className="min-h-24 rounded-lg border border-border bg-card p-4">
          {current ? (
            <>
              <div className="flex items-center gap-2">
                <Badge cls={current.classification} size={26} />
                <p className="font-mono text-lg font-semibold">
                  {Math.ceil(ply / 2)}
                  {ply % 2 === 1 ? '. ' : '... '}
                  {current.move.san}
                </p>
                <span className="text-sm" style={{ color: CLASSIFICATION_META[current.classification].color }}>
                  {CLASSIFICATION_META[current.classification].label}
                </span>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-pretty">{describeMove(current)}</p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Начальная позиция. Листайте ходы кнопками внизу или нажмите на график.</p>
          )}
        </div>

        {[
          ['Лучше было', betterLine],
          ['Продолжение по движку', nextLine],
        ].map(
          ([title, steps]) =>
            (steps as Step[]).length > 0 && (
              <div key={title as string} className="rounded-lg border border-border bg-card p-3">
                <p className="mb-2 text-xs uppercase tracking-wider text-muted-foreground">{title as string}</p>
                <div className="flex flex-wrap gap-1 font-mono text-sm">
                  {(steps as Step[]).map((s, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setVariation({ fen: s.fen, from: s.from, to: s.to })}
                      className={cn(
                        'rounded bg-secondary px-2 py-1.5',
                        variation?.fen === s.fen && 'bg-accent text-accent-foreground',
                      )}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>
            ),
        )}
        {variation && (
          <Button variant="secondary" className="h-11" onClick={() => setVariation(null)}>
            <X /> Выйти из варианта
          </Button>
        )}

        <div ref={stripRef} className="flex gap-1 overflow-x-auto rounded-lg border border-border bg-card p-2 font-mono text-sm">
          {moves.map((m, i) => (
            <button
              key={i}
              type="button"
              data-current={i + 1 === ply}
              onClick={() => setPly(i + 1)}
              className={cn(
                'flex shrink-0 items-center gap-1 rounded px-2 py-1.5',
                i + 1 === ply ? 'bg-accent text-accent-foreground' : 'bg-secondary',
              )}
            >
              {i % 2 === 0 && <span className="text-xs opacity-60">{i / 2 + 1}.</span>}
              {m.move.san}
              <span className="size-2 rounded-full" style={{ background: CLASSIFICATION_META[m.classification].color }} />
            </button>
          ))}
        </div>

        {coach.text&&<div className="rounded-lg border border-border bg-card p-3 text-xs leading-relaxed"><div className="mb-1.5 flex items-center justify-between"><span className="font-semibold uppercase tracking-wider text-accent">Итог тренера</span>{coach.turningPly>0&&<button type="button" onClick={()=>{setVsBot(false);setRetryMode(false);setPly(coach.turningPly)}} className="inline-flex items-center gap-1 rounded bg-secondary px-2 py-0.5 text-[11px] font-medium text-foreground"><Flame className="size-3 text-orange-400"/>Переломный ход</button>}</div><p className="text-muted-foreground">{coach.text}</p></div>}
<div className="rounded-lg border border-border bg-card p-3">
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-x-3 gap-y-1 text-sm">
            <span className="text-center font-mono text-xl font-semibold">{acc('w')}</span>
            <span className="text-xs uppercase tracking-wider text-muted-foreground">Точность</span>
            <span className="text-center font-mono text-xl font-semibold">{acc('b')}</span>
            <span className="text-center font-mono text-xs text-accent">{gameRating(moves, "w", game)??"—"}</span><span className="text-center text-[11px] uppercase text-muted-foreground">Рейтинг</span><span className="text-center font-mono text-xs text-accent">{gameRating(moves, "b", game)??"—"}</span>
<div className="col-span-3 my-1 flex flex-wrap gap-1.5">{vsBot?<Button size="sm" variant="destructive" className="flex-1" onClick={()=>{setVsBot(false);setBotFen(null)}}><X className="mr-1 size-3.5"/>Выйти из игры с движком {botThinking?"(...)":""}</Button>:<Button size="sm" variant="secondary" className="flex-1" onClick={startBot}><Bot className="mr-1 size-3.5"/>Доиграть с движком</Button>}<Button size="sm" variant="secondary" onClick={shareReport} title="Поделиться разбором"><Share2 className="size-3.5"/>{shared?<span className="ml-1 text-[10px]">OK</span>:null}</Button><Button size="sm" variant="secondary" onClick={downloadPgn} title="Скачать PGN с анализом"><Download className="size-3.5"/></Button></div>
{mistPlies.length>0&&<div className="col-span-3 my-1"><Button size="sm" variant="secondary" className="w-full" onClick={nextMist}><RotateCcw className="mr-1 size-3.5"/>{retryMode?(retryOk==="solved"?"Верно! Следующая ошибка →":"Сыграйте лучший ход ("+current?.bestSan+"?)"):`Исправить ошибки (${mistPlies.length})`}</Button></div>}
{CLASSIFICATION_ORDER.filter((c) => cw[c] || cb[c]).map((c) => (
              <div key={c} className="contents">
                <span className="text-center font-mono">{cw[c] ?? 0}</span>
                <span className="flex items-center gap-1.5 text-xs" style={{ color: CLASSIFICATION_META[c].color }}>
                  <Badge cls={c} size={16} /> {CLASSIFICATION_META[c].label}
                </span>
                <span className="text-center font-mono">{cb[c] ?? 0}</span>
              </div>
            ))}
          </div>
        </div>

        <Button
          variant="ghost"
          onClick={() => {
            setReview(null); setVsBot(false); setBotFen(null); setAutoPlay(false); setRetryMode(false); setVariation(null); pushedReviewHistoryRef.current = false
            setPly(0)
          }}
        >
          Загрузить другую партию
        </Button>
      </section>

      <nav
        aria-label="Навигация по партии"
        className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-6 gap-1 border-t border-border bg-background/95 px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur lg:static lg:hidden"
      >
        <Button variant="secondary" className="h-12" onClick={() => setPly(0)} disabled={ply === 0} aria-label="В начало">
          <ChevronFirst />
        </Button>
        <Button variant="secondary" className="h-12" onClick={() => setPly((p) => p - 1)} disabled={ply === 0} aria-label="Назад">
          <ChevronLeft />
        </Button>
        <Button className="h-12" onClick={() => setPly((p) => p + 1)} disabled={ply === total} aria-label="Вперёд">
          <ChevronRight />
        </Button>
        <Button variant="secondary" className="h-12" onClick={() => setPly(total)} disabled={ply === total} aria-label="В конец">
          <ChevronLast />
        </Button>
        <Button variant="secondary" className="h-12" onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))} aria-label="Перевернуть доску">
          <FlipVertical2 /></Button><Button variant="secondary" className="h-12" onClick={()=>setAutoPlay(a=>!a)} aria-label="Авто">{autoPlay?<Pause />:<Play />}
        </Button>
      </nav>
    </div>
  )
}
