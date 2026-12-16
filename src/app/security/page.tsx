'use client';

import React from 'react';
import { LegalLayout } from '@/components/legal/LegalLayout';
import { ShieldCheck, Lock, KeyRound } from 'lucide-react';

export default function SecurityPage() {
  return (
    <LegalLayout
      title="Security Overview"
      subtitle="How Plan Poster safeguards your account credentials, connected social channels, and scheduled media."
      badge="Workspace Protection"
      effectiveDate="Updated December 2026"
    >
      <div className="space-y-12 text-sm text-gray-700 leading-relaxed max-w-4xl">
        {/* Top Highlight Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 rounded-2xl bg-[#CAE6D1]/60 border border-[#9CC7A8]/80">
            <div className="w-8 h-8 rounded-xl bg-[#CAE6D1] text-[#182B1E] border border-[#9CC7A8] flex items-center justify-center mb-2 shadow-xs">
              <Lock className="w-4 h-4" />
            </div>
            <div className="font-bold text-gray-900 text-xs">Encrypted Storage</div>
            <div className="text-[11px] text-gray-600 mt-1">
              Workspace records, media references, and channel permissions are protected with encryption at rest.
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-gray-50 border border-gray-200/80">
            <div className="w-8 h-8 rounded-xl bg-gray-900 text-white flex items-center justify-center mb-2 shadow-xs">
              <KeyRound className="w-4 h-4" />
            </div>
            <div className="font-bold text-gray-900 text-xs">Workspace Isolation</div>
            <div className="text-[11px] text-gray-600 mt-1">
              Every customer workspace is isolated so your channels, drafts, and schedule remain strictly private.
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-gray-50 border border-gray-200/80">
            <div className="w-8 h-8 rounded-xl bg-[#386646] text-white flex items-center justify-center mb-2 shadow-xs">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div className="font-bold text-gray-900 text-xs">Encrypted Connections</div>
            <div className="text-[11px] text-gray-600 mt-1">
              All traffic between your browser and Plan Poster runs exclusively over secure HTTPS.
            </div>
          </div>
        </div>

        {/* 1. Zero Password Storage */}
        <section id="channel-authorization" className="space-y-4">
          <div className="flex items-center space-x-2 text-gray-900">
            <span className="font-mono text-xs font-bold text-[#386646]">01</span>
            <h2 className="text-xl font-bold">Direct Channel Authorization</h2>
          </div>

          <div className="p-4 rounded-2xl bg-[#CAE6D1]/55 border border-[#9CC7A8]/70 text-xs text-[#182B1E]">
            <strong className="block font-bold mb-1">Summary in Plain English:</strong>
            We never ask for or store your social media passwords. You connect channels through each platform&apos;s official login screen and can disconnect anytime.
          </div>

          <p>
            When connecting Instagram, Facebook, LinkedIn, or Threads:
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-xs text-gray-600">
            <li><strong>No Social Passwords Stored:</strong> You authorize Plan Poster directly on the official sign-in screen of Meta or LinkedIn.</li>
            <li><strong>Server-Side Protection:</strong> Channel credentials are stored securely on our servers and never exposed unnecessarily.</li>
            <li><strong>Instant Disconnection:</strong> Removing a channel inside Connections revokes workspace access immediately.</li>
          </ul>
        </section>

        {/* 2. Workspace Privacy */}
        <section id="workspace-privacy" className="space-y-4">
          <div className="flex items-center space-x-2 text-gray-900">
            <span className="font-mono text-xs font-bold text-[#386646]">02</span>
            <h2 className="text-xl font-bold">Account &amp; Workspace Privacy</h2>
          </div>

          <div className="p-4 rounded-2xl bg-[#CAE6D1]/55 border border-[#9CC7A8]/70 text-xs text-[#182B1E]">
            <strong className="block font-bold mb-1">Summary in Plain English:</strong>
            Only your authorized workspace session can access your connected pages, scheduled posts, and analytics.
          </div>

          <p className="text-xs text-gray-600 leading-relaxed">
            Every workspace enforces strict access verification before loading connected channels, drafts, calendar queues, or performance insights. Your unpublished drafts and media stay private to your workspace.
          </p>
        </section>

        {/* 3. Responsible Disclosure */}
        <section id="responsible-disclosure" className="space-y-4">
          <div className="flex items-center space-x-2 text-gray-900">
            <span className="font-mono text-xs font-bold text-[#386646]">03</span>
            <h2 className="text-xl font-bold">Responsible Vulnerability Reporting</h2>
          </div>

          <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200/80 text-xs text-amber-950">
            <strong className="block font-bold mb-1">Found a potential security concern?</strong>
            Please report any suspected security issue directly to our team so we can investigate promptly.
          </div>

          <ul className="list-disc pl-5 space-y-1 text-xs text-gray-600">
            <li>Send details to <a href="mailto:planposter.team@gmail.com" className="text-blue-600 underline font-semibold">planposter.team@gmail.com</a>.</li>
            <li>Please do not access, modify, or share data belonging to other accounts.</li>
            <li>Include clear reproduction steps so our team can review and resolve the issue quickly.</li>
          </ul>
        </section>
      </div>
    </LegalLayout>
  );
}
