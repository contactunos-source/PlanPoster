'use client';

import React from 'react';
import Link from 'next/link';
import { LegalLayout } from '@/components/legal/LegalLayout';
import {
  FileText,
  Lock,
  ShieldCheck,
  Trash2,
  ExternalLink,
  HelpCircle,
  ArrowRight,
} from 'lucide-react';

export default function LegalCenterPage() {
  const policies = [
    {
      title: 'Terms of Service',
      description: 'The agreement governing your account, subscription plans, usage rules, and content ownership.',
      href: '/terms',
      badge: 'Terms',
      icon: FileText,
      color: 'bg-blue-50 text-blue-700 border-blue-200',
    },
    {
      title: 'Privacy Policy',
      description: 'How we collect, protect, and handle personal details and connected social channels.',
      href: '/privacy',
      badge: 'Data Protection',
      icon: Lock,
      color: 'bg-[#CAE6D1]/65 text-[#1F3A28] border-[#A4CEB0]',
    },
    {
      title: 'Security Overview',
      description: 'How Plan Poster safeguards your account sessions, workspace data, and channel connections.',
      href: '/security',
      badge: 'Protection',
      icon: ShieldCheck,
      color: 'bg-gray-100 text-gray-800 border-gray-200',
    },
    {
      title: 'User Data Deletion',
      description: 'Step-by-step instructions for disconnecting channels and deleting your account data.',
      href: '/data-deletion',
      badge: 'Account Removal',
      icon: Trash2,
      color: 'bg-rose-50 text-rose-700 border-rose-200',
    },
  ];

  const faqs = [
    {
      q: 'Who owns the content I publish through Plan Poster?',
      a: 'You retain 100% ownership of all images, videos, captions, and media you upload or publish. Plan Poster only uses them as needed to deliver your scheduled posts to your connected channels.',
    },
    {
      q: 'Does Plan Poster sell user data or social credentials?',
      a: 'No. We never sell, rent, or trade your personal details, post content, or social account permissions to advertisers or data brokers.',
    },
    {
      q: 'How does Plan Poster access my Instagram, Facebook, LinkedIn, and Threads accounts?',
      a: 'You authorize access directly through each platform’s official sign-in dialog. You can disconnect any channel at any time from your Connections page or inside your social account security settings.',
    },
    {
      q: 'How can I completely delete my account and workspace data?',
      a: 'You can disconnect channels anytime from your dashboard, or visit our User Data Deletion page to request complete account removal.',
    },
  ];

  return (
    <LegalLayout
      title="Legal &amp; Compliance Center"
      subtitle="Access Plan Poster's policies, platform compliance notices, and data protection standards in one central hub."
      badge="Transparency First"
      effectiveDate="Updated December 2026"
    >
      <div className="space-y-12 text-sm text-gray-700 leading-relaxed max-w-4xl">
        {/* Intro */}
        <section className="space-y-3">
          <p className="text-base text-gray-800 leading-relaxed">
            At Plan Poster, clarity and account safety come first. Below you will find our terms, privacy policy, security overview, and data removal guidelines for creators and teams.
          </p>
        </section>

        {/* Policy Cards Grid */}
        <section className="space-y-4">
          <h2 className="text-xl font-bold text-gray-900">Official Policies &amp; Documents</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {policies.map((p) => {
              const Icon = p.icon;
              return (
                <Link
                  key={p.href}
                  href={p.href}
                  className="p-5 rounded-2xl border border-gray-200/90 bg-white hover:border-black hover:shadow-md transition-all group flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <div className="w-9 h-9 rounded-xl bg-gray-100 group-hover:bg-black group-hover:text-white transition-colors flex items-center justify-center text-gray-800">
                        <Icon className="w-4 h-4" />
                      </div>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${p.color}`}>
                        {p.badge}
                      </span>
                    </div>

                    <h3 className="text-base font-bold text-gray-900 group-hover:text-black mb-1">
                      {p.title}
                    </h3>
                    <p className="text-xs text-gray-600 leading-relaxed">
                      {p.description}
                    </p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-gray-100 flex items-center text-xs font-semibold text-gray-900 group-hover:translate-x-0.5 transition-transform">
                    <span>Read policy</span>
                    <ArrowRight className="w-3.5 h-3.5 ml-1 text-[#386646]" />
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        {/* Third-Party Social Platform Notices */}
        <section className="space-y-4 pt-6 border-t border-gray-100">
          <h2 className="text-xl font-bold text-gray-900">Supported Social Platforms</h2>
          <p className="text-xs text-gray-600">
            Plan Poster connects directly to the social networks supported in your workspace. Your use of connected channels is governed by both Plan Poster policies and each platform&apos;s own terms:
          </p>

          <div className="space-y-2">
            <div className="p-4 rounded-xl bg-gray-50 border border-gray-200/70 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
              <div>
                <span className="font-bold text-gray-900 block">Meta Platforms (Facebook Pages, Instagram &amp; Threads)</span>
                <span className="text-gray-600">Follows Meta Platform Terms, Instagram Community Guidelines, and Threads terms of use.</span>
              </div>
              <div className="flex items-center space-x-3 shrink-0">
                <a
                  href="https://developers.facebook.com/terms"
                  target="_blank"
                  rel="noreferrer"
                  className="text-blue-600 font-semibold hover:underline inline-flex items-center space-x-1"
                >
                  <span>Meta Terms</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-gray-50 border border-gray-200/70 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
              <div>
                <span className="font-bold text-gray-900 block">LinkedIn</span>
                <span className="text-gray-600">Follows LinkedIn Professional Community Policies and platform terms.</span>
              </div>
            </div>
          </div>
        </section>

        {/* Copyright Notice */}
        <section className="space-y-3 pt-6 border-t border-gray-100">
          <h2 className="text-xl font-bold text-gray-900">Copyright &amp; Takedown Notice</h2>
          <p className="text-xs text-gray-600 leading-relaxed">
            Plan Poster respects intellectual property rights. If you believe material scheduled or hosted through Plan Poster infringes your copyright, send a formal notification including identification of the copyrighted work, the relevant URL, your contact details, and a statement of good-faith belief.
          </p>
          <p className="text-xs text-gray-600">
            Submit copyright notices to: <a href="mailto:planposter.team@gmail.com" className="text-blue-600 underline font-semibold">planposter.team@gmail.com</a> (Attn: Legal / Copyright Agent).
          </p>
        </section>

        {/* FAQ Section */}
        <section className="space-y-4 pt-6 border-t border-gray-100">
          <h2 className="text-xl font-bold text-gray-900">Frequently Asked Legal Questions</h2>
          <div className="space-y-3">
            {faqs.map((faq, i) => (
              <div key={i} className="p-4 rounded-2xl bg-gray-50 border border-gray-100">
                <h3 className="font-bold text-gray-900 text-xs mb-1.5 flex items-center space-x-1.5">
                  <HelpCircle className="w-3.5 h-3.5 text-[#386646] shrink-0" />
                  <span>{faq.q}</span>
                </h3>
                <p className="text-xs text-gray-600 leading-relaxed pl-5">
                  {faq.a}
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </LegalLayout>
  );
}
