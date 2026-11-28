import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Connected Channels | Plan Poster',
  description: 'Connect and manage your Instagram, Facebook, LinkedIn, YouTube, and Threads channels.',
};

export default function ConnectionsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
