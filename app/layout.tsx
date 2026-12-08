import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { IBM_Plex_Sans, IBM_Plex_Mono, Noto_Sans_Symbols_2 } from 'next/font/google'
import './globals.css'

const plexSans = IBM_Plex_Sans({ subsets: ['latin', 'cyrillic'], weight: ['400', '500', '600'], variable: '--font-plex-sans' })
const plexMono = IBM_Plex_Mono({ subsets: ['latin', 'cyrillic'], weight: ['400', '600'], variable: '--font-plex-mono' })
const pieceFont = Noto_Sans_Symbols_2({ subsets: ['symbols'], weight: '400', variable: '--font-pieces' })

export const metadata: Metadata = {
  manifest: "/manifest.json",
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "Chess Review" },
  title: 'Дебютный тренер — учите шахматные дебюты',
  description: 'Изучайте шахматные дебюты с объяснением каждого хода и тренируйтесь играть их по памяти.',
  generator: 'v0.app',
  applicationName: 'Дебютный тренер',
  appleWebApp: {
    capable: true,
    title: 'Дебюты',
    statusBarStyle: 'black',
  },
  icons: {
    icon: [
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: '/apple-icon.png',
  },
}

export const viewport: Viewport = {
  colorScheme: 'dark',
  themeColor: '#111613',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="ru" className={`${plexSans.variable} ${plexMono.variable} ${pieceFont.variable} bg-background`}>
      <body className="antialiased">
        {children}
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
