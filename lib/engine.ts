import { Chess } from 'chess.js'
import type { PositionEval, Score } from '@/lib/analysis'

type RawLine = { kind: 'cp' | 'mate'; value: number; pv: string[] }

export class Engine {
  private worker: Worker
  private listener: ((line: string) => void) | null = null

  constructor() {
    this.worker = new Worker('/engine/stockfish-19-lite-single.js')
    this.worker.onmessage = (event) => {
      if (typeof event.data === 'string') this.listener?.(event.data)
    }
  }

  private waitFor(match: (line: string) => boolean) {
    return new Promise<string>((resolve) => {
      this.listener = (line) => {
        if (match(line)) {
          this.listener = null
          resolve(line)
        }
      }
    })
  }

  async init(multiPv = 2) {
    const uciOk = this.waitFor((l) => l === 'uciok')
    this.worker.postMessage('uci')
    await uciOk
    this.worker.postMessage(`setoption name MultiPV value ${multiPv}`)
    const ready = this.waitFor((l) => l === 'readyok')
    this.worker.postMessage('isready')
    await ready
  }

  async evaluate(fen: string, depth: number): Promise<PositionEval> {
    const game = new Chess(fen)
    const legalMoves = game.moves().length
    const turn = game.turn()

    if (game.isCheckmate()) {
      return { score: { kind: 'mate', value: 0, winner: turn === 'w' ? 'b' : 'w' }, legalMoves }
    }
    if (game.isDraw() || legalMoves === 0) {
      return { score: { kind: 'cp', value: 0 }, legalMoves }
    }

    const lines = new Map<number, RawLine>()
    const done = new Promise<string>((resolve) => {
      this.listener = (line) => {
        if (line.startsWith('info') && line.includes(' pv ')) {
          const score = line.match(/score (cp|mate) (-?\d+)/)
          if (!score) return
          const multipv = Number(line.match(/multipv (\d+)/)?.[1] ?? 1)
          const pv = line.split(' pv ')[1].trim().split(' ')
          lines.set(multipv, { kind: score[1] as 'cp' | 'mate', value: Number(score[2]), pv })
        } else if (line.startsWith('bestmove')) {
          this.listener = null
          resolve(line.split(' ')[1])
        }
      }
    })

    this.worker.postMessage(`position fen ${fen}`)
    this.worker.postMessage(`go depth ${depth}`)
    const bestmove = await done

    const toWhite = (raw: RawLine): Score => {
      if (raw.kind === 'cp') return { kind: 'cp', value: turn === 'w' ? raw.value : -raw.value }
      const moverWins = raw.value > 0
      return {
        kind: 'mate',
        value: Math.abs(raw.value),
        winner: moverWins === (turn === 'w') ? 'w' : 'b',
      }
    }

    const first = lines.get(1)
    const second = lines.get(2)
    return {
      score: first ? toWhite(first) : { kind: 'cp', value: 0 },
      best: bestmove && bestmove !== '(none)' ? bestmove : first?.pv[0],
      second: second ? toWhite(second) : undefined,
      pv: first?.pv.slice(0, 8),
      legalMoves,
    }
  }

  terminate() {
    this.listener = null
    this.worker.terminate()
  }
}
