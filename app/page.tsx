import { AppTabs } from '@/components/app-tabs'

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-7xl flex-col gap-6 px-4 py-6 lg:px-8">
      <header className="flex flex-col gap-1">
        <p className="font-mono text-xs uppercase tracking-widest text-accent">Дебютный тренер</p>
        <h1 className="text-3xl font-semibold text-balance md:text-4xl">Выучите дебюты ход за ходом</h1>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground text-pretty">
          Изучайте главные дебюты с объяснением каждого хода, а затем проверьте себя в режиме тренировки.
        </p>
      </header>
      <AppTabs />
    </main>
  )
}
