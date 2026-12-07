/**
 * Plan Poster - Central Brand Identity Configuration
 * Single source of truth for all brand names, slogans, domains, and asset paths.
 */
export const BRAND = {
  name: 'Plan Poster',
  shortName: 'Plan Poster',
  uppercaseName: 'PLAN POSTER',
  legalName: 'Plan Poster SaaS',
  domain: 'planposter.com',
  supportEmail: 'support@planposter.com',
  adminEmail: 'admin@planposter.com',
  tagline: 'Multi-Platform Social Media Scheduling, Management & Publishing',
  description: 'Schedule, edit, and publish content seamlessly across Instagram, Facebook, LinkedIn, and Twitter from one unified workspace.',
  copyright: `© ${new Date().getFullYear()} Plan Poster. All rights reserved.`,
  assets: {
    logoBlack: '/images/plan-poster-bird-black.png',
    logoWhite: '/images/plan-poster-bird-white.png',
    logoDarkBoxed: '/images/plan-poster-logo-dark.png',
    logoSquare512: '/images/plan-poster-logo-512.png',
    icon48: '/images/plan-poster-icon-48.png',
    icon96: '/images/plan-poster-icon-96.png',
    icon192: '/images/plan-poster-icon-192.png',
    ogImage: '/images/plan-poster-og.png',
    favicon: '/favicon.ico',
    faviconSvg: '/icon.svg',
    birdSvg: '/plan-poster-bird.svg',
  },
} as const;

export default BRAND;
