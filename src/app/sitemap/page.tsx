'use client';

import React from 'react';
import Link from 'next/link';
import { LegalLayout } from '@/components/legal/LegalLayout';
import {
  Home,
  LayoutDashboard,
  Calendar,
  Layers,
  BarChart3,
  Settings,
  Scale,
  FileText,
  Lock,
  ShieldCheck,
  Trash2,
  ArrowRight,
  CreditCard,
} from 'lucide-react';

export default function SitemapPage() {
  const sections = [
    {
      category: 'Public Website & Pricing',
      description: 'Explore Plan Poster features, subscription plans, and workspace sign-in.',
      links: [
        { href: '/', title: 'Home Landing Page', desc: 'Main product overview, supported channels, comparison, and pricing.', icon: Home },
        { href: '/pricing', title: 'Pricing & Plans', desc: 'Compare Free, Starter, Pro, Growth, and Agency plans.', icon: Layers },
        { href: '/login', title: 'Sign In to Workspace', desc: 'Sign in with email and password or single sign-on.', icon: Lock },
        { href: '/login?mode=signup', title: 'Create Free Account', desc: 'Get started free and connect Instagram, Facebook, LinkedIn, and Threads.', icon: ArrowRight },
      ],
    },
    {
      category: 'Creator Studio & Dashboard',
      description: 'Schedule posts, manage your calendar, connect channels, and review analytics.',
      links: [
        { href: '/dashboard', title: 'New Post Launchpad', desc: 'Start composing text, image, carousel, Reel, or Story posts.', icon: LayoutDashboard },
        { href: '/posts', title: 'Posts Manager', desc: 'View, filter, edit, or publish scheduled, published, and draft posts.', icon: Layers },
        { href: '/calendar', title: 'Content Calendar', desc: 'Interactive day, week, month, and year visual publishing schedule.', icon: Calendar },
        { href: '/connections', title: 'Connected Channels', desc: 'Connect and manage Instagram, Facebook Pages, LinkedIn, and Threads accounts.', icon: Settings },
        { href: '/analytics', title: 'Analytics & Insights', desc: 'Track post delivery, views, engagement metrics, and channel growth.', icon: BarChart3 },
        { href: '/plans-and-billings', title: 'Plans & Billings', desc: 'Review your active plan, channel capacity, and upgrade options.', icon: CreditCard },
      ],
    },
    {
      category: 'Trust, Privacy & Legal',
      description: 'Legal documentation, privacy practices, security overview, and data deletion guidance.',
      links: [
        { href: '/legal', title: 'Legal & Compliance Center', desc: 'Central directory of policies, platform notices, and FAQs.', icon: Scale },
        { href: '/terms', title: 'Terms of Service', desc: 'User agreement, content ownership, and subscription terms.', icon: FileText },
        { href: '/privacy', title: 'Privacy Policy', desc: 'How Plan Poster collects, secures, and handles workspace data.', icon: Lock },
        { href: '/security', title: 'Security Overview', desc: 'Account protection, workspace isolation, and encryption practices.', icon: ShieldCheck },
        { href: '/data-deletion', title: 'User Data Deletion Instructions', desc: 'How to disconnect channels and remove your account data.', icon: Trash2 },
      ],
    },
  ];

  return (
    <LegalLayout
      title="Plan Poster Sitemap"
      subtitle="Directory of Plan Poster public pages, studio routes, and legal documentation."
      badge="Site Directory"
      effectiveDate="Active Routes"
    >
      <div className="space-y-12 max-w-4xl">
        <p className="text-sm text-gray-700 leading-relaxed">
          Browse the pages and studio sections available across <strong>planposter.com</strong>.
        </p>

        {sections.map((section, idx) => (
          <div key={idx} className="space-y-4 pt-6 border-t border-gray-100 first:border-t-0 first:pt-0">
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-gray-900">
                {section.category}
              </h2>
              <p className="text-xs text-gray-500 mt-1">
                {section.description}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {section.links.map((link) => {
                const Icon = link.icon;
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    className="p-4 rounded-2xl border border-gray-200/80 bg-white hover:border-black hover:shadow-xs transition-all group flex items-start space-x-3.5"
                  >
                    <div className="w-8 h-8 rounded-xl bg-gray-100 group-hover:bg-black group-hover:text-white transition-colors flex items-center justify-center text-gray-800 shrink-0 mt-0.5">
                      <Icon className="w-4 h-4" />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center space-x-1.5">
                        <span className="font-bold text-gray-900 text-xs group-hover:text-black truncate">
                          {link.title}
                        </span>
                        <ArrowRight className="w-3 h-3 text-gray-400 group-hover:text-black group-hover:translate-x-0.5 transition-all shrink-0" />
                      </div>
                      <p className="text-[11px] text-gray-500 leading-relaxed mt-1 line-clamp-2">
                        {link.desc}
                      </p>
                      <span className="font-mono text-[10px] text-[#1F3A28] mt-1.5 block">
                        {link.href}
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </LegalLayout>
  );
}
