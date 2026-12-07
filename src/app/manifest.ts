import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Plan Poster',
    short_name: 'Plan Poster',
    description: 'Enterprise multi-platform social media publishing, scheduling, and analytics platform.',
    start_url: '/',
    display: 'standalone',
    background_color: '#FFFFFF',
    theme_color: '#0F172A',
    icons: [
      {
        src: '/images/plan-poster-icon-48.png',
        sizes: '48x48',
        type: 'image/png',
      },
      {
        src: '/images/plan-poster-icon-96.png',
        sizes: '96x96',
        type: 'image/png',
      },
      {
        src: '/images/plan-poster-icon-192.png',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: '/images/plan-poster-logo-512.png',
        sizes: '512x512',
        type: 'image/png',
      },
    ],
  };
}
