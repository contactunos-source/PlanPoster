'use client';

import React from 'react';
import Link from 'next/link';
import { LegalLayout } from '@/components/legal/LegalLayout';

export default function TermsOfServicePage() {
  return (
    <LegalLayout
      title="Terms of Service"
      subtitle="The agreement governing your use of Plan Poster's social media scheduling, publishing, and analytics workspace."
      badge="Terms of Use"
      effectiveDate="Last Updated: December 2026"
    >
      <div className="space-y-12 text-sm text-gray-700 leading-relaxed max-w-4xl">
        {/* Intro Banner */}
        <div className="p-5 rounded-2xl bg-gray-50 border border-gray-200 text-xs text-gray-700 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <span className="font-bold text-gray-900 block text-sm mb-1">
              Plain-English Summary Provided
            </span>
            <span>
              Each section below includes a short plain-English summary explaining what the term means for creators and teams using Plan Poster.
            </span>
          </div>
          <Link
            href="/privacy"
            className="shrink-0 text-xs font-semibold text-[#1F3A28] hover:text-[#182B1E] underline"
          >
            Read Privacy Policy &rarr;
          </Link>
        </div>

        {/* 1. Service and Account */}
        <section id="service-overview" className="space-y-4">
          <div className="flex items-center space-x-2 text-gray-900">
            <span className="font-mono text-xs font-bold text-[#386646]">01</span>
            <h2 className="text-xl font-bold">Service &amp; Account Overview</h2>
          </div>

          <div className="p-4 rounded-2xl bg-[#CAE6D1]/55 border border-[#9CC7A8]/70 text-xs text-[#182B1E]">
            <strong className="block font-bold mb-1">Summary in Plain English:</strong>
            Plan Poster gives you tools to schedule, customize, and publish posts across Instagram, Facebook Pages, LinkedIn, and Threads from one workspace.
          </div>

          <p>
            Welcome to Plan Poster (&quot;Plan Poster&quot;, &quot;we&quot;, &quot;us&quot;, or &quot;our&quot;). Plan Poster provides a software-as-a-service (SaaS) application accessible at <strong>planposter.com</strong> that helps creators, brands, and teams compose, schedule, publish, and measure social media content.
          </p>
          <p>
            By registering an account, connecting social media channels, or using our platform, you confirm that you have read and agreed to these Terms of Service and our Privacy Policy. If you do not agree, do not use our service.
          </p>
        </section>

        {/* 2. Eligibility */}
        <section id="eligibility" className="space-y-4">
          <div className="flex items-center space-x-2 text-gray-900">
            <span className="font-mono text-xs font-bold text-[#386646]">02</span>
            <h2 className="text-xl font-bold">Eligibility &amp; Authority</h2>
          </div>

          <div className="p-4 rounded-2xl bg-[#CAE6D1]/55 border border-[#9CC7A8]/70 text-xs text-[#182B1E]">
            <strong className="block font-bold mb-1">Summary in Plain English:</strong>
            You must be at least 18 years old. If you manage accounts on behalf of a company or client, you must have permission to connect their channels.
          </div>

          <p>
            You must be at least 18 years of age (or the age of legal majority in your jurisdiction) to create an account or use Plan Poster. By agreeing to these Terms, you confirm that:
          </p>
          <ul className="list-disc pl-5 space-y-1 text-xs text-gray-600">
            <li>You have the legal capacity to enter into a binding agreement;</li>
            <li>Your account has not been previously suspended or terminated for policy violations;</li>
            <li>If registering on behalf of a business or organization, you have authority to bind that organization to these Terms.</li>
          </ul>
        </section>

        {/* 3. Account Registration & Security */}
        <section id="accounts" className="space-y-4">
          <div className="flex items-center space-x-2 text-gray-900">
            <span className="font-mono text-xs font-bold text-[#386646]">03</span>
            <h2 className="text-xl font-bold">Accounts &amp; Security</h2>
          </div>

          <div className="p-4 rounded-2xl bg-[#CAE6D1]/55 border border-[#9CC7A8]/70 text-xs text-[#182B1E]">
            <strong className="block font-bold mb-1">Summary in Plain English:</strong>
            You are responsible for keeping your login credentials safe and for activity carried out in your workspace.
          </div>

          <p>
            To access publishing and scheduling tools, you must register with a valid email and password or supported sign-in method. You agree to provide accurate account information and keep your credentials confidential.
          </p>
          <p>
            If you suspect unauthorized access to your workspace, notify us immediately at <a href="mailto:planposter.team@gmail.com" className="text-blue-600 underline">planposter.team@gmail.com</a>.
          </p>
        </section>

        {/* 4. Payment & Subscriptions */}
        <section id="payments" className="space-y-4">
          <div className="flex items-center space-x-2 text-gray-900">
            <span className="font-mono text-xs font-bold text-[#386646]">04</span>
            <h2 className="text-xl font-bold">Subscription &amp; Billing Terms</h2>
          </div>

          <div className="p-4 rounded-2xl bg-[#CAE6D1]/55 border border-[#9CC7A8]/70 text-xs text-[#182B1E]">
            <strong className="block font-bold mb-1">Summary in Plain English:</strong>
            Plan Poster offers a Free plan plus paid Starter, Pro, Growth, and Agency plans. Paid plans renew on your selected monthly or yearly billing cycle and can be canceled anytime.
          </div>

          <p>
            <strong>Plans &amp; Renewals:</strong> Plan Poster offers a Free tier alongside paid subscription plans (Starter, Pro, Growth, and Agency). Paid subscriptions are billed on a recurring monthly or annual cycle through supported payment processors.
          </p>
          <p>
            <strong>Cancellation:</strong> You may cancel your paid subscription at any time from your account billing settings. After cancellation, access continues until the end of your current prepaid billing period without further renewal charges.
          </p>
          <p>
            <strong>Refunds:</strong> Except where required by law, subscription charges are non-refundable once billed. Contact support if you encounter a verified billing error.
          </p>
        </section>

        {/* 5. Content Ownership & License */}
        <section id="user-content" className="space-y-4">
          <div className="flex items-center space-x-2 text-gray-900">
            <span className="font-mono text-xs font-bold text-[#386646]">05</span>
            <h2 className="text-xl font-bold">Content Ownership &amp; Licenses</h2>
          </div>

          <div className="p-4 rounded-2xl bg-[#CAE6D1]/55 border border-[#9CC7A8]/70 text-xs text-[#182B1E]">
            <strong className="block font-bold mb-1">Summary in Plain English:</strong>
            You retain 100% ownership of your captions, images, and videos. You only grant Plan Poster permission to store and publish them according to your schedule.
          </div>

          <p>
            <strong>Your Ownership:</strong> You retain complete ownership and intellectual property rights in all text, photos, graphics, video files, and media you upload or publish through Plan Poster (&quot;User Content&quot;).
          </p>
          <p>
            <strong>Limited License to Plan Poster:</strong> Solely to provide the publishing and scheduling service, you grant Plan Poster a limited, royalty-free license to store, format, and transmit your User Content to the channels you authorize (Instagram, Facebook, LinkedIn, and Threads). This license ends when you delete the content or close your account.
          </p>
        </section>

        {/* 6. Third-Party Platform Rules */}
        <section id="third-party" className="space-y-4">
          <div className="flex items-center space-x-2 text-gray-900">
            <span className="font-mono text-xs font-bold text-[#386646]">06</span>
            <h2 className="text-xl font-bold">Connected Social Platform Standards</h2>
          </div>

          <div className="p-4 rounded-2xl bg-[#CAE6D1]/55 border border-[#9CC7A8]/70 text-xs text-[#182B1E]">
            <strong className="block font-bold mb-1">Summary in Plain English:</strong>
            Content you schedule for Instagram, Facebook, LinkedIn, or Threads must comply with each platform&apos;s own community and publishing policies.
          </div>

          <p>
            When connecting channels to Plan Poster, you agree to comply with the applicable rules of each network you use:
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-xs text-gray-600">
            <li>
              <strong>Meta Platforms (Facebook Pages, Instagram &amp; Threads):</strong> Posts, Reels, Stories, and Threads updates must follow applicable community guidelines and platform policies.
            </li>
            <li>
              <strong>LinkedIn:</strong> Profile and company page posts must adhere to LinkedIn&apos;s professional community policies and acceptable use rules.
            </li>
          </ul>
        </section>

        {/* 7. Prohibited Conduct */}
        <section id="prohibited-conduct" className="space-y-4">
          <div className="flex items-center space-x-2 text-gray-900">
            <span className="font-mono text-xs font-bold text-[#386646]">07</span>
            <h2 className="text-xl font-bold">Prohibited Conduct &amp; Safety Standards</h2>
          </div>

          <div className="p-4 rounded-2xl bg-[#CAE6D1]/55 border border-[#9CC7A8]/70 text-xs text-[#182B1E]">
            <strong className="block font-bold mb-1">Summary in Plain English:</strong>
            Do not use Plan Poster for spam, malware, harassment, copyright infringement, or illegal content.
          </div>

          <p>
            You agree that you will <strong>NOT</strong>:
          </p>
          <ul className="list-disc pl-5 space-y-1 text-xs text-gray-600">
            <li>Distribute malicious software, phishing links, or harmful code;</li>
            <li>Engage in automated spam or deceptive publishing behavior;</li>
            <li>Publish unlawful content, harassment, hate speech, or infringing intellectual property;</li>
            <li>Violate child safety laws — any confirmed violation leads to immediate termination and reporting;</li>
            <li>Attempt to disrupt, scrape, or reverse engineer any part of Plan Poster.</li>
          </ul>
        </section>

        {/* 8. Disclaimers & Limitation of Liability */}
        <section id="disclaimers" className="space-y-4">
          <div className="flex items-center space-x-2 text-gray-900">
            <span className="font-mono text-xs font-bold text-[#386646]">08</span>
            <h2 className="text-xl font-bold">Disclaimers &amp; Limitation of Liability</h2>
          </div>

          <div className="p-4 rounded-2xl bg-[#CAE6D1]/55 border border-[#9CC7A8]/70 text-xs text-[#182B1E]">
            <strong className="block font-bold mb-1">Summary in Plain English:</strong>
            Plan Poster is provided &quot;as-is&quot;. We are not responsible for external social network outages or policy changes outside our control.
          </div>

          <p>
            THE SERVICE IS PROVIDED ON AN &quot;AS IS&quot; AND &quot;AS AVAILABLE&quot; BASIS WITHOUT WARRANTIES OF ANY KIND, EXPRESS OR IMPLIED. PLAN POSTER DOES NOT GUARANTEE UNINTERRUPTED AVAILABILITY WHEN EXTERNAL SOCIAL PLATFORMS EXPERIENCE OUTAGES, MAINTENANCE, OR POLICY UPDATES.
          </p>
          <p>
            TO THE MAXIMUM EXTENT PERMITTED BY LAW, PLAN POSTER SHALL NOT BE LIABLE FOR INDIRECT, INCIDENTAL, OR CONSEQUENTIAL DAMAGES. TOTAL AGGREGATE LIABILITY FOR ANY CLAIM IS LIMITED TO THE AMOUNT PAID BY YOU TO PLAN POSTER IN THE TWELVE (12) MONTHS PRECEDING THE CLAIM, OR US $100 IF GREATER.
          </p>
        </section>

        {/* 9. Termination */}
        <section id="termination" className="space-y-4">
          <div className="flex items-center space-x-2 text-gray-900">
            <span className="font-mono text-xs font-bold text-[#386646]">09</span>
            <h2 className="text-xl font-bold">Term &amp; Termination</h2>
          </div>

          <div className="p-4 rounded-2xl bg-[#CAE6D1]/55 border border-[#9CC7A8]/70 text-xs text-[#182B1E]">
            <strong className="block font-bold mb-1">Summary in Plain English:</strong>
            You can close your account at any time. We may suspend or close accounts that breach these terms.
          </div>

          <p>
            These Terms apply as long as you maintain an account. You may close your account at any time through Settings or our <Link href="/data-deletion" className="text-blue-600 underline">User Data Deletion</Link> page. We may suspend or terminate access if these Terms are breached.
          </p>
        </section>

        {/* 10. Contact */}
        <section id="contact" className="space-y-2 pt-6 border-t border-gray-100">
          <h2 className="text-lg font-bold text-gray-900">10. Contact Information</h2>
          <p>
            For questions regarding these Terms of Service or legal inquiries, contact:
          </p>
          <div className="p-4 rounded-2xl bg-gray-50 border border-gray-200 text-xs space-y-1 font-mono">
            <div><strong>Entity:</strong> Plan Poster Technologies Inc.</div>
            <div><strong>Email:</strong> planposter.team@gmail.com</div>
            <div><strong>Website:</strong> https://planposter.com</div>
          </div>
        </section>
      </div>
    </LegalLayout>
  );
}
