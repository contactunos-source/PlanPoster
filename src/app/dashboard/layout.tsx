import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Dashboard | Plan Poster',
  description: 'Multi-platform publishing dashboard and smart social scheduler.',
};

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return children;
}
