import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Settings | Plan Poster',
  description: 'Account settings, subscription, security, and workspace preferences.',
};

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
