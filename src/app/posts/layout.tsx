import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Posts Management | Plan Poster',
  description: 'Manage, schedule, and review social media posts across all connected channels.',
};

export default function PostsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
