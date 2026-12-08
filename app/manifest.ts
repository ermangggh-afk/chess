import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Дебютный тренер',
    short_name: 'Дебюты',
    description: 'Изучайте шахматные дебюты с объяснением каждого хода и тренируйтесь играть их по памяти.',
    start_url: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#111613',
    theme_color: '#111613',
    lang: 'ru',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
