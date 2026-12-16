'use client';

import React from 'react';
import Link from 'next/link';
import { LegalLayout } from '@/components/legal/LegalLayout';

export default function PrivacyPolicyPage() {
  return (
    <LegalLayout
      title="Privacy Policy"
      subtitle="How Plan Poster collects, protects, and handles your personal data and connected social accounts."
      badge="Privacy &amp; Data Protection"
      effectiveDate="Last Updated: December 2026"
    >
      <div className="space-y-12 text-sm text-gray-700 leading-relaxed max-w-4xl">
        {/* Intro Plain English Notice */}
        <div className="p-5 rounded-2xl bg-gray-50 border border-gray-200 text-xs text-gray-700 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <span className="font-bold text-gray-900 block text-sm mb-1">
              Your Privacy &amp; Data Rights
            </span>
            <span>
              Plan Poster does not sell your personal data, advertising profiles, or social account permissions to any third party. Your information is processed only to deliver your scheduled posts and insights.
            </span>
          </div>
          <Link
            href="/security"
            className="shrink-0 text-xs font-semibold text-[#1F3A28] hover:text-[#182B1E] underline"
          >
            Review Security Overview &rarr;
          </Link>
        </div>

        {/* 1. Information We Collect */}
        <section id="collection" className="space-y-4">
          <div className="flex items-center space-x-2 text-gray-900">
            <span className="font-mono text-xs font-bold text-[#386646]">01</span>
            <h2 className="text-xl font-bold">Information We Collect</h2>
          </div>

          <div className="p-4 rounded-2xl bg-[#CAE6D1]/55 border border-[#9CC7A8]/70 text-xs text-[#182B1E]">
            <strong className="block font-bold mb-1">Summary in Plain English:</strong>
            We collect the account details you provide (such as your name and email address), the content you upload to schedule, and authorized permissions for your connected channels.
          </div>

          <p>
            When you create an account, manage workspaces, and connect channels on Plan Poster, we collect information across three categories:
          </p>

          <div className="space-y-3">
            <div className="p-4 rounded-xl bg-gray-50 border border-gray-100">
              <h3 className="font-bold text-gray-900 text-xs mb-1">A. Account Registration Information</h3>
              <p className="text-xs text-gray-600">
                When creating an account via email sign-up or single sign-on, we store your name, email address, securely protected credentials, and profile image.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-gray-50 border border-gray-100">
              <h3 className="font-bold text-gray-900 text-xs mb-1">B. Post Content &amp; Media Assets</h3>
              <p className="text-xs text-gray-600">
                Captions, titles, scheduled dates, tags, images, and videos uploaded to our composer or calendar to be published to your connected channels.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-gray-50 border border-gray-100">
              <h3 className="font-bold text-gray-900 text-xs mb-1">C. Operational &amp; Delivery Logs</h3>
              <p className="text-xs text-gray-600">
                Basic browser metadata, timestamps, and post delivery confirmations used to keep your workspace responsive and troubleshoot publishing errors.
              </p>
            </div>
          </div>
        </section>

        {/* 2. Connected Social Media Accounts */}
        <section id="social-data" className="space-y-4">
          <div className="flex items-center space-x-2 text-gray-900">
            <span className="font-mono text-xs font-bold text-[#386646]">02</span>
            <h2 className="text-xl font-bold">Connected Social Media Accounts</h2>
          </div>

          <div className="p-4 rounded-2xl bg-[#CAE6D1]/55 border border-[#9CC7A8]/70 text-xs text-[#182B1E]">
            <strong className="block font-bold mb-1">Summary in Plain English:</strong>
            When you link Instagram, Facebook, LinkedIn, or Threads accounts, we only request the permissions required to publish your content and display your analytics.
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Instagram & Facebook */}
            <div className="p-4 rounded-2xl border border-gray-200 bg-white">
              <div className="flex items-center space-x-2 mb-2">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-600"></span>
                <h3 className="font-bold text-gray-900 text-xs">Facebook Pages &amp; Instagram</h3>
              </div>
              <p className="text-xs text-gray-600 leading-relaxed">
                We access Page names, Page identifiers, Instagram account details, and publishing permissions strictly to schedule posts, Reels, and Stories you configure inside your workspace.
              </p>
            </div>

            {/* Threads */}
            <div className="p-4 rounded-2xl border border-gray-200 bg-white">
              <div className="flex items-center space-x-2 mb-2">
                <span className="w-2.5 h-2.5 rounded-full bg-gray-950"></span>
                <h3 className="font-bold text-gray-900 text-xs">Threads</h3>
              </div>
              <p className="text-xs text-gray-600 leading-relaxed">
                We store authorized profile identifiers and publishing permissions solely to publish your scheduled text, image, and video updates to Threads.
              </p>
            </div>

            {/* LinkedIn */}
            <div className="p-4 rounded-2xl border border-gray-200 bg-white md:col-span-2">
              <div className="flex items-center space-x-2 mb-2">
                <span className="w-2.5 h-2.5 rounded-full bg-sky-700"></span>
                <h3 className="font-bold text-gray-900 text-xs">LinkedIn</h3>
              </div>
              <p className="text-xs text-gray-600 leading-relaxed">
                We access your LinkedIn profile and company page publishing permissions to publish scheduled updates, images, and videos directly at your chosen times.
              </p>
            </div>
          </div>
        </section>

        {/* 3. How We Use Data */}
        <section id="use-of-data" className="space-y-4">
          <div className="flex items-center space-x-2 text-gray-900">
            <span className="font-mono text-xs font-bold text-[#386646]">03</span>
            <h2 className="text-xl font-bold">How We Use Your Personal Data</h2>
          </div>

          <div className="p-4 rounded-2xl bg-[#CAE6D1]/55 border border-[#9CC7A8]/70 text-xs text-[#182B1E]">
            <strong className="block font-bold mb-1">Summary in Plain English:</strong>
            We use your data exclusively to run Plan Poster: publishing your scheduled posts on time, isolating workspaces safely, and showing your analytics.
          </div>

          <p>
            Plan Poster processes collected information for the following business purposes:
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-xs text-gray-600">
            <li><strong>Scheduled Publishing:</strong> Dispatching posts and media to authorized social channels at your chosen time.</li>
            <li><strong>Workspace Protection:</strong> Keeping each customer account isolated so other users can never access your workspace content or channels.</li>
            <li><strong>Analytics &amp; Reporting:</strong> Gathering post delivery status and audience engagement metrics for your workspace.</li>
            <li><strong>Customer Support:</strong> Assisting you with channel connections, scheduling questions, or billing requests.</li>
            <li><strong>No Ad Targeting:</strong> We never use your social post content or permissions to build advertising profiles, nor do we sell information to data brokers.</li>
          </ul>
        </section>

        {/* 4. Security & Storage */}
        <section id="security-measures" className="space-y-4">
          <div className="flex items-center space-x-2 text-gray-900">
            <span className="font-mono text-xs font-bold text-[#386646]">04</span>
            <h2 className="text-xl font-bold">Security &amp; Data Retention</h2>
          </div>

          <div className="p-4 rounded-2xl bg-[#CAE6D1]/55 border border-[#9CC7A8]/70 text-xs text-[#182B1E]">
            <strong className="block font-bold mb-1">Summary in Plain English:</strong>
            Your session credentials, channel permissions, and media are encrypted in storage and during transfer.
          </div>

          <p>
            We apply industry-standard safeguards to protect your workspace:
          </p>
          <ul className="list-disc pl-5 space-y-1 text-xs text-gray-600">
            <li><strong>Encryption at Rest &amp; in Transit:</strong> Stored records and authorized credentials are encrypted and transmitted exclusively over HTTPS.</li>
            <li><strong>Workspace Isolation:</strong> Channel permissions are scoped to your workspace and kept private.</li>
            <li><strong>Data Retention:</strong> Drafts, scheduled posts, and connected channel records remain stored while your workspace is active and are removed upon disconnection or account deletion.</li>
          </ul>
        </section>

        {/* 5. User Rights & Deletion */}
        <section id="user-rights" className="space-y-4">
          <div className="flex items-center space-x-2 text-gray-900">
            <span className="font-mono text-xs font-bold text-[#386646]">05</span>
            <h2 className="text-xl font-bold">Your Privacy Rights &amp; Data Deletion</h2>
          </div>

          <div className="p-4 rounded-2xl bg-[#CAE6D1]/55 border border-[#9CC7A8]/70 text-xs text-[#182B1E]">
            <strong className="block font-bold mb-1">Summary in Plain English:</strong>
            You stay in full control of your data. You can update workspace details, disconnect any social channel, or delete your account at any time.
          </div>

          <p>
            Under applicable privacy regulations, you have the right to:
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-xs text-gray-600">
            <li>Access and review the personal information associated with your account;</li>
            <li>Correct inaccurate or outdated workspace details;</li>
            <li>Request permanent deletion of your account and associated channel records;</li>
            <li>Disconnect social channels at any time from your Connections dashboard.</li>
          </ul>
          <p className="mt-3">
            For instructions on removing permissions or requesting full account deletion, visit our{' '}
            <Link href="/data-deletion" className="text-blue-600 underline font-bold">
              User Data Deletion Instructions
            </Link>.
          </p>
        </section>

        {/* 6. Children's Privacy */}
        <section id="children" className="space-y-3">
          <div className="flex items-center space-x-2 text-gray-900">
            <span className="font-mono text-xs font-bold text-[#386646]">06</span>
            <h2 className="text-xl font-bold">Children&apos;s Privacy</h2>
          </div>
          <p className="text-xs text-gray-600">
            Plan Poster is not intended for individuals under the age of 18. We do not knowingly collect personal information from minors. If you believe a minor has created an account, please contact us and we will promptly remove the data.
          </p>
        </section>

        {/* 7. Contact Us */}
        <section id="contact" className="space-y-2 pt-6 border-t border-gray-100">
          <h2 className="text-lg font-bold text-gray-900">7. Privacy Contact</h2>
          <p>
            If you have questions or requests regarding this Privacy Policy or your workspace data, contact us:
          </p>
          <div className="p-4 rounded-2xl bg-gray-50 border border-gray-200 text-xs space-y-1 font-mono">
            <div><strong>Email:</strong> planposter.team@gmail.com</div>
            <div><strong>Privacy Requests:</strong> privacy@planposter.com</div>
            <div><strong>Support:</strong> support@planposter.com</div>
          </div>
        </section>
      </div>
    </LegalLayout>
  );
}
