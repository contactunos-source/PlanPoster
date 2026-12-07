import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://planposter.com';

  return {
    rules: [
      {
        userAgent: '*',
        allow: [
          '/',
          '/pricing',
          '/login',
          '/legal',
          '/terms',
          '/privacy',
          '/security',
          '/sitemap',
          '/data-deletion',
          '/images/',
          '/favicon.ico',
          '/icon.svg',
          '/icon.png',
          '/apple-icon.png',
          '/plan-poster-bird.svg',
          '/manifest.webmanifest',
        ],
        disallow: ['/api/', '/admin', '/admin/'],
      },
      {
        userAgent: 'Googlebot-Image',
        allow: ['/images/', '/favicon.ico', '/icon.svg', '/icon.png', '/apple-icon.png', '/plan-poster-bird.svg'],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
    host: baseUrl,
  };
}
