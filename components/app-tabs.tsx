'use client'

import { useState } from 'react'
import { OpeningTrainer } from '@/components/opening-trainer'
import { GameAnalyzer } from '@/components/game-analyzer'
import { cn } from '@/lib/utils'

const TABS = [
  ['analysis', 'Анализ партии'],
  ['openings', 'Дебюты'],
] as const

export function AppTabs() {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('analysis')
  const [trainOpeningId, setTrainOpeningId] = useState<string | null>(null)
  const [trainNonce, setTrainNonce] = useState(0)

  const handleTrainOpening = (id: string) => {
    setTrainOpeningId(id)
    setTrainNonce((n) => n + 1)
    setTab('openings')
  }

  return (
    <>
      <div role="tablist" className="grid grid-cols-2 gap-1 rounded-lg bg-secondary p-1 md:max-w-sm">
        {TABS.map(([value, label]) => (
          <button
            key={value}
            role="tab"
            type="button"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            className={cn(
              'rounded-md px-3 py-2.5 text-sm font-medium transition-colors',
              tab === value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground',
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'analysis' ? (
        <GameAnalyzer onTrainOpening={handleTrainOpening} />
      ) : (
        <OpeningTrainer key={trainNonce} initialOpeningId={trainOpeningId ?? undefined} initialMode={trainOpeningId ? "practice" : undefined} />
      )}
    </>
  )
}
