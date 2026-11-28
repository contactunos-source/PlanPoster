import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Analytics & Insights | Plan Poster',
  description: 'Track audience growth, post performance, and cross-platform analytics.',
};

export default function AnalyticsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
