import type { MetadataRoute } from 'next';
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'AI Professor', short_name: 'Professor', description: 'A personal professor for university subjects.', start_url: '/', id: '/', display: 'standalone', background_color: '#f8eff1', theme_color: '#a4133c', categories: ['education'],
    icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png' }, { src: '/icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
    shortcuts: [{ name: 'Ask the professor', url: '/chat' }, { name: 'Review flashcards', url: '/flashcards' }],
  };
}
