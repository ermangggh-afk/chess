import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'
import { openings } from '@/lib/openings'

export type Score =
  | { kind: 'cp'; value: number }
  | { kind: 'mate'; value: number; winner: Color }

export type PositionEval = {
  score: Score
  best?: string
  second?: Score
  pv?: string[]
  legalMoves: number
}

export type Classification =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder'

export const CLASSIFICATION_ORDER: Classification[] = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
]

export const CLASSIFICATION_META: Record<Classification, { label: string; color: string }> = {
  brilliant: { label: 'Блестящий', color: 'var(--cls-brilliant)' },
  great: { label: 'Отличный', color: 'var(--cls-great)' },
  best: { label: 'Лучший', color: 'var(--cls-best)' },
  excellent: { label: 'Превосходно', color: 'var(--cls-excellent)' },
  good: { label: 'Хорошо', color: 'var(--cls-good)' },
  book: { label: 'Теория', color: 'var(--cls-book)' },
  inaccuracy: { label: 'Неточность', color: 'var(--cls-inaccuracy)' },
  mistake: { label: 'Ошибка', color: 'var(--cls-mistake)' },
  miss: { label: 'Упущение', color: 'var(--cls-miss)' },
  blunder: { label: 'Зевок', color: 'var(--cls-blunder)' },
}

export type ParsedGame = {
  headers: Record<string, string>
  moves: Move[]
  fens: string[]
}

export type AnalyzedMove = {
  move: Move
  classification: Classification
  accuracy: number
  bestSan?: string
  bestUci?: string
  evalBefore: Score
  evalAfter: Score
}

const PIECE_VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 }

export function parsePgn(pgn: string): ParsedGame {
  const game = new Chess()
  game.loadPgn(pgn.trim())
  const moves = game.history({ verbose: true })
  if (moves.length === 0) throw new Error('В партии нет ходов')
  const fens = [moves[0].before, ...moves.map((m) => m.after)]
  return { headers: game.getHeaders(), moves, fens }
}

export function scoreToCp(score: Score) {
  if (score.kind === 'cp') return score.value
  return (score.winner === 'w' ? 1 : -1) * (10000 - score.value * 10)
}

export function whiteWinPct(score: Score) {
  const cp = Math.max(-10000, Math.min(10000, scoreToCp(score)))
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1)
}

function winPctFor(color: Color, score: Score) {
  const white = whiteWinPct(score)
  return color === 'w' ? white : 100 - white
}

export function formatScore(score: Score) {
  if (score.kind === 'mate') {
    if (score.value === 0) return score.winner === 'w' ? '1-0' : '0-1'
    return `${score.winner === 'w' ? '' : '-'}M${score.value}`
  }
  const pawns = score.value / 100
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`
}

export function uciToSan(fen: string, uci: string) {
  try {
    const game = new Chess(fen)
    return game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] ?? 'q' }).san
  } catch {
    return undefined
  }
}

function bookLength(moves: Move[]) {
  let longest = 0
  for (const opening of openings) {
    let k = 0
    while (k < opening.moves.length && k < moves.length && opening.moves[k].san === moves[k].san) k++
    longest = Math.max(longest, k)
  }
  return longest
}

function isSacrifice(move: Move) {
  if (move.piece === 'p' || move.piece === 'k') return false
  const captured = move.captured ? PIECE_VALUE[move.captured] : 0
  if (PIECE_VALUE[move.piece] - captured < 2) return false

  const after = new Chess(move.after)
  const opponent = after.turn()
  const attackers = after.attackers(move.to as Square, opponent)
  if (attackers.length === 0) return false

  const defenders = after.attackers(move.to as Square, move.color)
  const cheapestAttacker = Math.min(...attackers.map((sq) => PIECE_VALUE[after.get(sq)!.type]))
  return defenders.length === 0 || cheapestAttacker < PIECE_VALUE[move.piece]
}

export function moveAccuracy(winLoss: number): number {
if (winLoss <= 0) return 100;
return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.115 * winLoss) - 3.1669));
}

export async function fetchOpeningInfo(game: ParsedGame): Promise<{ bookLen: number; eco?: string; name?: string }> { let b=bookLength(game.moves), eco=game.headers.ECO, name=game.headers.Opening; for(const op of openings){ let k=0; while(k<op.moves.length&&k<game.moves.length&&op.moves[k].san===game.moves[k].san)k++; if(k>=2&&k>=b){ name=op.name; } } for(let i=0;i<Math.min(game.moves.length,24);i++){ try{ const u=game.moves[i].from+game.moves[i].to+(game.moves[i].promotion??""); const r=await fetch("https://explorer.lichess.ovh/masters?fen="+encodeURIComponent(game.fens[i])+"&moves=25&topGames=0",{signal:AbortSignal.timeout(3000)}); if(!r.ok)break; const d=await r.json(); if(d.opening?.name){ eco=d.opening.eco; name=d.opening.name; } if(d.moves?.find((m:any)=>m.uci===u&&(m.white+m.draws+m.black)>=1)){ b=Math.max(b,i+1); continue; } const r2=await fetch("https://explorer.lichess.ovh/lichess?fen="+encodeURIComponent(game.fens[i])+"&ratings=2000,2200,2500&moves=25&topGames=0",{signal:AbortSignal.timeout(3000)}); if(r2.ok){ const d2=await r2.json(); if(!name&&d2.opening?.name){ eco=d2.opening.eco; name=d2.opening.name; } if(d2.moves?.find((m:any)=>m.uci===u&&(m.white+m.draws+m.black)>=20)){ b=Math.max(b,i+1); continue; } } break; }catch{break;} } return { bookLen: b, eco, name }; }
export async function fetchBookLength(game: ParsedGame): Promise<number> { return (await fetchOpeningInfo(game)).bookLen; }
export function classifyGame(game: ParsedGame, evals: (PositionEval | undefined)[], customBook?: number): AnalyzedMove[] {
  const book = customBook ?? bookLength(game.moves)
  const result: AnalyzedMove[] = []

  for (let i = 0; i < game.moves.length; i++) {
    const before = evals[i]
    const after = evals[i + 1]
    if (!before || !after) break

    const move = game.moves[i]
    const uci = move.from + move.to + (move.promotion ?? '')
    const wpBefore = winPctFor(move.color, before.score)
    const wpAfter = winPctFor(move.color, after.score)
    const drop = Math.max(0, wpBefore - wpAfter)
    const isBest = before.best === uci
    const bestSan = before.best ? uciToSan(move.before, before.best) : undefined

    let classification: Classification
    if (i < book) {
      classification = 'book'
    } else if (isBest) {
      classification = 'best'
      if (
        before.second &&
        before.legalMoves > 1 &&
        wpBefore < 94 &&
        wpBefore - winPctFor(move.color, before.second) >= 15
      ) {
        classification = 'great'
      }
    } else if (drop < 2) {
      classification = 'excellent'
    } else if (drop < 3.5) {
      classification = 'good'
    } else if (drop < 10) {
      classification = 'inaccuracy'
    } else if (drop < 20) {
      classification = 'mistake'
    } else {
      classification = 'blunder'
    }

    if ((isBest || drop < 2) && i >= book && wpAfter >= 50 && wpBefore < 92 && (before.second ? wpBefore - winPctFor(move.color, before.second) >= 10 : true) && isSacrifice(move)) {
      classification = 'brilliant'
    }

    const previous = result[i - 1]?.classification
    if (
      (previous === 'mistake' || previous === 'blunder') &&
      (classification === 'mistake' || classification === 'blunder') &&
      wpBefore >= 60
    ) {
      classification = 'miss'
    }

    result.push({
      move,
      classification,
      accuracy: classification === 'book' ? 100 : moveAccuracy(drop),
      bestSan,
      bestUci: before.best,
      evalBefore: before.score,
      evalAfter: after.score,
    })
  }
  return result
}

export function playerAccuracy(moves: AnalyzedMove[], color: Color, depth = 14): number | null {
  const side = moves.filter(m => m.move.color === color);
  if (!side.length) return null;
  const map: Record<string, number> = { brilliant: 100, great: 99, best: 98, book: 98, excellent: 91, good: 80, inaccuracy: 55, mistake: 25, miss: 25, blunder: 0 };
  const boost = depth <= 11 ? 0 : depth <= 14 ? -3.2 : -3.5;
  const sum = side.reduce((acc, m) => acc + Math.min(100, (map[m.classification] ?? 80) + boost), 0);
  return Math.round((sum / side.length) * 10) / 10;
}

export const SAMPLE_PGN = `[Event "Paris Opera"]
[Site "Paris FRA"]
[Date "1858.??.??"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7
8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7
14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`

export function buildCoachSummary(game: ParsedGame, moves: AnalyzedMove[], evals: PositionEval[]) {
  if (!moves.length) return { text: "", turningPly: 0 };
  let maxSwing = 0, turningPly = 1;
  for (let i = 0; i < moves.length; i++) {
    const swing = Math.abs(whiteWinPct(moves[i].evalAfter) - whiteWinPct(moves[i].evalBefore));
    if (swing > maxSwing) { maxSwing = swing; turningPly = i + 1; }
  }
  const wAcc = playerAccuracy(moves, "w") ?? 0;
  const bAcc = playerAccuracy(moves, "b") ?? 0;
  const wBlunders = moves.filter(m => m.move.color === "w" && (m.classification === "blunder" || m.classification === "mistake")).length;
  const bBlunders = moves.filter(m => m.move.color === "b" && (m.classification === "blunder" || m.classification === "mistake")).length;
  const turnMove = moves[turningPly - 1];
  const turnNum = Math.ceil(turningPly / 2) + (turningPly % 2 === 1 ? "." : "...");
  const side = turnMove.move.color === "w" ? "Белые" : "Чёрные";
  const leader = wAcc > bAcc + 3 ? "Белые играли точнее (" + wAcc.toFixed(1) + "% против " + bAcc.toFixed(1) + "%)." : bAcc > wAcc + 3 ? "Чёрные играли точнее (" + bAcc.toFixed(1) + "% против " + wAcc.toFixed(1) + "%)." : "Оба соперника провели партию на равном уровне точности.";
  const text = leader + " Ошибок/зевков: " + wBlunders + " у белых и " + bBlunders + " у чёрных. Переломный момент — ход " + turnNum + " " + turnMove.move.san + " (" + side + ", " + CLASSIFICATION_META[turnMove.classification].label.toLowerCase() + ").";
  return { text, turningPly };
}

export function exportAnnotatedPgn(game: ParsedGame, moves: AnalyzedMove[]) {
  const g = new Chess();
  Object.entries(game.headers).forEach(([k, v]) => g.setHeader(k, v));
  moves.forEach((m) => {
    g.move(m.move.san);
    const label = CLASSIFICATION_META[m.classification].label;
    const alt = m.bestSan && m.bestSan !== m.move.san ? " | Лучше: " + m.bestSan : "";
    g.setComment("[%eval " + formatScore(m.evalAfter) + "] " + label + alt);
  });
  return g.pgn();
}

export function describeMove(m: AnalyzedMove, prev: PositionEval): string {
  const meta = CLASSIFICATION_META[m.classification];
  const alt = m.bestSan && m.bestSan !== m.move.san ? " Лучший ход: " + m.bestSan + "." : "";
  return meta.label + "." + alt;
}

export function gameRating(moves: AnalyzedMove[], color: Color, game?: ParsedGame, depth = 14): number | null {
  const acc = playerAccuracy(moves, color, depth);
  if (acc === null) return null;
  const blunders = moves.filter(m => m.move.color === color && m.classification === "blunder").length;
  const mistakes = moves.filter(m => m.move.color === color && m.classification === "mistake").length;
  const misses = moves.filter(m => m.move.color === color && m.classification === "miss").length;
  const baseElo = Number(color === "w" ? game?.headers?.WhiteElo : game?.headers?.BlackElo) || 1100;
  const res = game?.headers?.Result;
  const resultBonus = (color === "w" && res === "1-0") || (color === "b" && res === "0-1") ? 240 : (res === "1-0" || res === "0-1") ? -190 : 0;
  const perf = baseElo + 320 + (acc - 83) * 20 + resultBonus - blunders * 60 - mistakes * 35 - misses * 30;
  return Math.max(400, Math.min(3800, Math.round(perf / 5) * 5));
}
