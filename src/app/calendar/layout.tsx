import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Content Calendar | Plan Poster',
  description: 'Multi-platform social media calendar and visual publishing pipeline.',
};

export default function CalendarLayout({ children }: { children: React.ReactNode }) {
  return children;
}
