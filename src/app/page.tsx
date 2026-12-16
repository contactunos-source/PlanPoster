'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Layers,
  Menu,
  ShieldCheck,
  TrendingUp,
  X,
} from 'lucide-react';
import { PlanPosterLogo } from '@/components/PlanPosterLogo';
import { PlatformLogo } from '@/components/SocialIcons';
import { OFFICIAL_PLANS, BillingInterval, BillingCurrency, getPlanDisplayPrice } from '@/lib/pricing-config';
import { SocialPlatform } from '@/types/social';

interface ChannelShowcaseItem {
  id: Extract<SocialPlatform, 'instagram' | 'facebook' | 'linkedin' | 'threads'>;
  name: string;
  tag: string;
  headline: string;
  summary: string;
  formats: string[];
  accentBg: string;
  accentText: string;
}

const SUPPORTED_CHANNELS: ChannelShowcaseItem[] = [
  {
    id: 'instagram',
    name: 'Instagram',
    tag: 'Visual Publishing',
    headline: 'Reels, Carousels & Stories on schedule',
    summary:
      'Plan your visual grid, set cover frames, tag collaborators, and schedule Reels or Stories effortlessly.',
    formats: ['Feed Posts & Carousels', 'HD Reels with Custom Covers', 'Automated Stories'],
    accentBg: 'bg-pink-50 border-pink-200/80',
    accentText: 'text-pink-700',
  },
  {
    id: 'facebook',
    name: 'Facebook',
    tag: 'Page Growth',
    headline: 'Consistent Page updates & video distribution',
    summary:
      'Publish photo posts, Reels, Stories, and community announcements to your Pages without manual uploads.',
    formats: ['Page Photo & Link Posts', 'Facebook Reels & Videos', 'Page Stories'],
    accentBg: 'bg-blue-50 border-blue-200/80',
    accentText: 'text-blue-700',
  },
  {
    id: 'linkedin',
    name: 'LinkedIn',
    tag: 'Authority & B2B',
    headline: 'Professional articles, carousels & company posts',
    summary:
      'Build executive presence across personal profiles and company pages with clean formatting and timed delivery.',
    formats: ['Personal Profile Updates', 'Company Page Publishing', 'Video & Document Posts'],
    accentBg: 'bg-sky-50 border-sky-200/80',
    accentText: 'text-sky-700',
  },
  {
    id: 'threads',
    name: 'Threads',
    tag: 'Conversations',
    headline: 'Fast conversation starters & rich media',
    summary:
      'Share crisp updates, high-resolution images, and short videos to stay top of mind throughout the week.',
    formats: ['Text Updates & Notes', 'Image & Carousel Posts', 'Short-Form Video'],
    accentBg: 'bg-gray-100 border-gray-300/80',
    accentText: 'text-gray-900',
  },
];

const CORE_CAPABILITIES = [
  {
    code: '01',
    icon: Calendar,
    title: 'Visual Content Calendar',
    summary:
      'Plan days or weeks in one clear timeline, drag to adjust dates, and keep every channel consistently active.',
  },
  {
    code: '02',
    icon: Layers,
    title: 'Tailored Multi-Channel Composer',
    summary:
      'Create once and fine-tune captions, media formats, and post types individually for Instagram, Facebook, LinkedIn, and Threads.',
  },
  {
    code: '03',
    icon: TrendingUp,
    title: 'Clear Performance Insights',
    summary:
      'See reach, engagement trends, and top-performing posts across every connected account in one calm dashboard.',
  },
];

const COMPARISON_ITEMS = [
  {
    criterion: 'Post allowance on paid plans',
    planPoster: 'Unlimited posts on every paid plan',
    buffer: 'Capped queues or steep per-channel upgrades',
    postiz: 'Varies by tier and seat limits',
  },
  {
    criterion: 'Setup experience',
    planPoster: 'Ready in seconds, zero configuration needed',
    buffer: 'Simple web app, legacy split workflows',
    postiz: 'Requires hosting or extra setup steps',
  },
  {
    criterion: 'Failed post policy',
    planPoster: 'Failed posts never count toward free quota',
    buffer: 'Manual queue recovery required',
    postiz: 'Basic retry handling',
  },
  {
    criterion: 'Multi-format studio',
    planPoster: 'Posts, Reels, Stories & Carousels built in',
    buffer: 'Higher pricing required for advanced scheduling',
    postiz: 'Plugin-heavy interface for routine publishing',
  },
  {
    criterion: 'Pricing clarity',
    planPoster: 'Free plan + transparent plans from ₹999/mo',
    buffer: 'Per-channel pricing multiplies quickly',
    postiz: 'Higher monthly commitment per workspace',
  },
];

const LANDING_FAQS = [
  {
    q: 'Why is Plan Poster better than Buffer?',
    a: 'Buffer charges per connected channel and restricts advanced workflows on lower plans. Plan Poster gives you a generous free starter plan and unlocks unlimited monthly posts across every paid tier with modern Reel, Story, Carousel, and Threads scheduling in one clean workspace.',
  },
  {
    q: 'Why choose Plan Poster over Postiz?',
    a: 'Plan Poster is built for speed and clarity right out of the box. You get a refined, clutter-free studio with instant channel connection, visual calendar planning, and clear insights without managing complex setups or extra tools.',
  },
  {
    q: 'Which social media channels does Plan Poster support?',
    a: 'You can connect and schedule content directly to Instagram, Facebook Pages, LinkedIn, and Threads from one unified dashboard.',
  },
  {
    q: 'How does the Free plan work?',
    a: 'The Free plan lets you connect up to 3 social channels and publish or schedule up to 10 posts per month free forever. Failed posts never count against your allowance. Paid plans unlock unlimited posts.',
  },
  {
    q: 'Can I customize my post differently for each platform?',
    a: 'Yes. Write your core post once and customize captions, formats, and media details individually for Instagram, Facebook, LinkedIn, and Threads in the same view.',
  },
  {
    q: 'Are my social accounts safe with Plan Poster?',
    a: 'Yes. You sign in using each platform’s official authorization screen without sharing passwords, and you can connect or disconnect channels anytime with one click.',
  },
];

export default function LandingPage() {
  const [billingInterval, setBillingInterval] = useState<BillingInterval>('monthly');
  const [billingCurrency, setBillingCurrency] = useState<BillingCurrency>('USD');
  const [showYearlyToast, setShowYearlyToast] = useState(false);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [activeChannelIdx, setActiveChannelIdx] = useState(0);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const footerWordmarkBoxRef = useRef<HTMLDivElement>(null);
  const footerWordmarkTextRef = useRef<HTMLDivElement>(null);

  // Lazy session check only when user appears signed in
  useEffect(() => {
    if (typeof document === 'undefined' || !document.cookie.includes('pb_auth_session=1')) {
      return;
    }
    let mounted = true;
    import('@/lib/supabase')
      .then(({ supabase }) => {
        if (!supabase) return;
        supabase.auth.getSession().then(({ data: { session } }) => {
          if (mounted && session?.user) {
            setIsLoggedIn(true);
          }
        });
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  // Auto-fit massive footer wordmark cleanly to container width without overflow
  useEffect(() => {
    const box = footerWordmarkBoxRef.current;
    const text = footerWordmarkTextRef.current;
    if (!box || !text) return;

    const fit = () => {
      const boxWidth = box.clientWidth;
      if (boxWidth <= 0) return;
      const currentSize = parseFloat(getComputedStyle(text).fontSize) || 100;
      const textWidth = text.scrollWidth;
      if (textWidth > 0) {
        const target = Math.floor(Math.min(210, Math.max(40, (boxWidth * 0.96) * (currentSize / textWidth))));
        text.style.fontSize = `${target}px`;
      }
    };

    fit();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
    ro?.observe(box);
    return () => ro?.disconnect();
  }, []);

  const handleToggleInterval = (interval: BillingInterval) => {
    if (interval === billingInterval) return;
    setBillingInterval(interval);
    if (interval === 'yearly') {
      setShowYearlyToast(true);
      setTimeout(() => setShowYearlyToast(false), 4500);
    } else {
      setShowYearlyToast(false);
    }
  };

  const activeChannel = SUPPORTED_CHANNELS[activeChannelIdx] || SUPPORTED_CHANNELS[0];

  return (
    <div className="min-h-screen bg-white text-gray-950 font-sans selection:bg-gray-950 selection:text-white relative overflow-x-hidden">
      {/* ================= 1. FLOATING PILL NAVBAR (Previous Layout + Preserved Dashboard Pill) ================= */}
      <div className="fixed top-4 left-0 right-0 z-50 px-4 pointer-events-none">
        <nav className="max-w-4xl mx-auto bg-white/95 border border-gray-200/80 rounded-full px-5 py-2.5 shadow-sm shadow-gray-200/50 flex items-center justify-between pointer-events-auto">
          {/* Logo on Left (Like Previous Navbar) */}
          <PlanPosterLogo size="sm" href="/" />

          {/* Navigation Items Centered */}
          <div className="hidden md:flex items-center space-x-7 text-xs font-semibold text-gray-600">
            <a href="#features" className="hover:text-black transition-colors">
              Features
            </a>
            <a href="#channels" className="hover:text-black transition-colors">
              Channels
            </a>
            <a href="#compare" className="hover:text-black transition-colors">
              Compare
            </a>
            <a href="#pricing" className="hover:text-black transition-colors">
              Pricing
            </a>
            <a href="#faq" className="hover:text-black transition-colors">
              FAQ
            </a>
          </div>

          {/* Right Action Buttons (Preserving Dashboard Dark Pill Button Style) */}
          <div className="flex items-center space-x-2.5">
            {!isLoggedIn && (
              <Link
                href="/login"
                className="hidden sm:inline-flex px-3.5 py-1.5 rounded-full text-xs font-semibold text-gray-700 hover:text-black transition-colors"
              >
                Sign in
              </Link>
            )}

            <Link
              href={isLoggedIn ? '/dashboard' : '/login?mode=signup'}
              className="inline-flex items-center gap-2.5 pl-4 pr-1.5 py-1.5 rounded-full bg-gray-950 hover:bg-black text-white text-xs font-semibold transition-all shadow-xs group"
            >
              <span>{isLoggedIn ? 'Dashboard' : 'Start Free'}</span>
              <span className="w-7 h-7 rounded-full bg-white text-gray-950 flex items-center justify-center group-hover:scale-105 transition-transform">
                <ArrowUpRight className="w-3.5 h-3.5 stroke-[2.25]" />
              </span>
            </Link>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label="Toggle menu"
              className="md:hidden w-8 h-8 rounded-full border border-gray-200 flex items-center justify-center text-gray-800 hover:bg-gray-50 cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </nav>

        {/* Mobile Nav Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden mt-2 max-w-4xl mx-auto rounded-2xl border border-gray-200 bg-white shadow-lg px-5 py-4 space-y-2 text-sm font-semibold text-gray-700 pointer-events-auto">
            <a href="#features" onClick={() => setMobileMenuOpen(false)} className="block py-1.5 hover:text-black">
              Features
            </a>
            <a href="#channels" onClick={() => setMobileMenuOpen(false)} className="block py-1.5 hover:text-black">
              Channels
            </a>
            <a href="#compare" onClick={() => setMobileMenuOpen(false)} className="block py-1.5 hover:text-black">
              Compare
            </a>
            <a href="#pricing" onClick={() => setMobileMenuOpen(false)} className="block py-1.5 hover:text-black">
              Pricing
            </a>
            <a href="#faq" onClick={() => setMobileMenuOpen(false)} className="block py-1.5 hover:text-black">
              FAQ
            </a>
            {!isLoggedIn && (
              <Link href="/login" onClick={() => setMobileMenuOpen(false)} className="block py-1.5 text-black">
                Sign in
              </Link>
            )}
          </div>
        )}
      </div>

      {/* ================= 2. EDITORIAL TYPOGRAPHIC HERO (MATCHING REFERENCE COMPOSITION) ================= */}
      <section className="relative bg-white pt-28 sm:pt-36 pb-16 sm:pb-24 px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto">
        {/* Clean Accessible Screen-Reader / SEO H1 + Visual Staggered Display Lockup */}
        <h1 className="sr-only">
          All-in-one social media publishing platform.
        </h1>

        <div aria-hidden="true" className="select-none space-y-3 sm:space-y-5 lg:space-y-6">
          {/* ROW 1: "All-in-one" + Glossy Dark Capsule with Floating Instagram & Threads Cards */}
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-4 sm:gap-7">
            <span className="text-[2.65rem] sm:text-6xl lg:text-[5rem] xl:text-[5.75rem] font-extrabold tracking-[-0.045em] text-[#1C1E22] leading-[0.96]">
              All-in-one
            </span>

            {/* Top Obsidian 3D Capsule Slot */}
            <div className="relative inline-flex items-center">
              {/* Floating Top Tilted Instagram Card */}
              <div
                className="absolute -top-6 sm:-top-8 left-4 sm:left-7 z-20 w-11 h-11 sm:w-14 sm:h-14 rounded-2xl bg-white border border-gray-100 shadow-[0_12px_28px_rgba(15,23,42,0.12)] flex items-center justify-center -rotate-12"
              >
                <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-tr from-amber-500 via-pink-600 to-purple-600 flex items-center justify-center text-white shadow-2xs">
                  <PlatformLogo platform="instagram" className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
              </div>

              {/* Capsule Well (Translucent Frosted Glass over Mint Whisper) */}
              <div
                className="relative w-36 sm:w-52 lg:w-64 h-12 sm:h-16 lg:h-[74px] rounded-full overflow-hidden flex items-center justify-end pr-5 sm:pr-7 border border-[#CFE3D6]"
                style={{
                  background: 'linear-gradient(180deg, #E4F0E8 0%, #F4FAF6 54%, #E8F3EC 100%)',
                  boxShadow:
                    'inset 0 5px 12px rgba(35,64,44,0.09), inset 0 -2px 5px rgba(255,255,255,0.94), 0 10px 24px rgba(56,102,70,0.07)',
                }}
              >
                {/* Tucked Glossy Threads Card */}
                <div className="w-11 h-11 sm:w-14 sm:h-14 rounded-2xl bg-white border border-gray-200/90 shadow-md flex items-center justify-center rotate-[18deg] translate-y-2 transition-transform duration-300 hover:scale-105 hover:rotate-6">
                  <PlatformLogo platform="threads" className="w-5 h-5 sm:w-6 sm:h-6 text-gray-950" />
                </div>
              </div>
            </div>
          </div>

          {/* ROW 2: [Facebook Tile] + "social media" + [LinkedIn Tile] */}
          <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-6 lg:gap-8">
            {/* Floating Left Facebook Card */}
            <div className="w-11 h-11 sm:w-16 sm:h-16 rounded-2xl bg-white border border-gray-100 shadow-[0_14px_32px_rgba(15,23,42,0.09),0_2px_6px_rgba(15,23,42,0.04)] flex items-center justify-center -rotate-6 shrink-0 transition-transform duration-300 hover:scale-110 hover:rotate-0">
              <PlatformLogo platform="facebook" className="w-5 h-5 sm:w-7 sm:h-7 text-[#1877F2]" />
            </div>

            <span className="text-[2.65rem] sm:text-6xl lg:text-[5rem] xl:text-[5.75rem] font-extrabold tracking-[-0.045em] text-[#1C1E22] leading-[0.96] text-center">
              social media
            </span>

            {/* Floating Right LinkedIn Card */}
            <div className="w-11 h-11 sm:w-16 sm:h-16 rounded-2xl bg-white border border-gray-100 shadow-[0_14px_32px_rgba(15,23,42,0.09),0_2px_6px_rgba(15,23,42,0.04)] flex items-center justify-center rotate-6 shrink-0 transition-transform duration-300 hover:scale-110 hover:rotate-0">
              <PlatformLogo platform="linkedin" className="w-5 h-5 sm:w-7 sm:h-7 text-[#0A66C2]" />
            </div>
          </div>

          {/* ROW 3: Translucent Frosted Mint Capsule 2 with Floating Cards + "publishing platform." */}
          <div className="flex flex-wrap lg:flex-nowrap items-center justify-center lg:justify-end gap-4 sm:gap-6 pt-1">
            {/* Bottom Mint Whisper Frosted Glass Capsule Slot */}
            <div className="relative inline-flex items-center order-2 sm:order-1 shrink-0">
              <div
                className="relative w-32 sm:w-48 lg:w-52 h-12 sm:h-16 lg:h-[74px] rounded-full overflow-hidden flex items-center justify-start pl-5 sm:pl-6 border border-[#CFE3D6]"
                style={{
                  background: 'linear-gradient(180deg, #E4F0E8 0%, #F4FAF6 54%, #E8F3EC 100%)',
                  boxShadow:
                    'inset 0 5px 12px rgba(35,64,44,0.09), inset 0 -2px 5px rgba(255,255,255,0.94), 0 10px 24px rgba(56,102,70,0.07)',
                }}
              >
                {/* Tucked LinkedIn Card Inside Slot */}
                <div className="w-10 h-10 sm:w-14 sm:h-14 rounded-2xl bg-white border border-gray-200/90 shadow-md flex items-center justify-center -rotate-12 -translate-y-1 transition-transform duration-300 hover:scale-105 hover:rotate-0">
                  <PlatformLogo platform="linkedin" className="w-5 h-5 sm:w-6 sm:h-6 text-[#0A66C2]" />
                </div>
              </div>

              {/* Popping Out Foreground Facebook & Threads Cards */}
              <div className="absolute -bottom-5 sm:-bottom-6 right-5 sm:right-7 z-20 w-11 h-11 sm:w-14 sm:h-14 rounded-2xl bg-white border border-gray-100 shadow-[0_14px_30px_rgba(15,23,42,0.13)] flex items-center justify-center rotate-[-10deg] transition-transform duration-300 hover:scale-110 hover:rotate-0">
                <PlatformLogo platform="facebook" className="w-5 h-5 sm:w-6 sm:h-6 text-[#1877F2]" />
              </div>

              <div className="hidden sm:flex absolute -bottom-10 -right-5 z-10 w-12 h-12 rounded-2xl bg-white border border-gray-100 shadow-[0_14px_28px_rgba(15,23,42,0.11)] items-center justify-center rotate-[14deg] transition-transform duration-300 hover:scale-110 hover:rotate-0">
                <PlatformLogo platform="threads" className="w-5 h-5 text-gray-950" />
              </div>
            </div>

            <span className="order-1 sm:order-2 text-[2rem] sm:text-5xl lg:text-[3.85rem] xl:text-[4.65rem] font-extrabold tracking-[-0.045em] text-[#1C1E22] leading-[0.98] text-center sm:text-left lg:whitespace-nowrap">
              publishing platform
              <span className="relative inline-block text-[#1C1E22]">
                .
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-2 -right-3 w-10 h-10 rounded-full opacity-65"
                  style={{
                    background:
                      'radial-gradient(circle, rgba(202,230,209,0.75) 0%, rgba(255,255,255,0) 72%)',
                  }}
                />
              </span>
            </span>
          </div>
        </div>

        {/* Centered Primary Hero CTA (Matching Mint Whisper Frosted Polish) */}
        <div className="mt-14 sm:mt-16 flex justify-center">
          <Link
            href={isLoggedIn ? '/dashboard' : '/login?mode=signup'}
            className="inline-flex items-center gap-2.5 px-7 py-3.5 rounded-full text-xs sm:text-sm font-bold text-[#182B1E] border border-[#C6DED0] hover:border-[#9CC7A8] transition-all hover:scale-[1.02] active:scale-[0.99]"
            style={{
              background: 'linear-gradient(180deg, #F6FAF7 0%, #E7F2EB 100%)',
              boxShadow: '0 8px 22px rgba(35,64,44,0.09), inset 0 1px 0 rgba(255,255,255,0.96)',
            }}
          >
            <span>{isLoggedIn ? 'Open Dashboard' : 'Start Free'}</span>
            <ArrowRight className="w-4 h-4 stroke-[2.25] text-[#182B1E]" />
          </Link>
        </div>
      </section>

      {/* ================= 3. CORE STUDIO CAPABILITIES ================= */}
      <section id="features" className="py-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-widest text-[#386646]">
              Focused Studio
            </span>
            <h2 className="mt-1 text-3xl sm:text-4xl font-extrabold text-gray-950 tracking-tight">
              Everything you need, nothing in the way
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-gray-600 max-w-md">
            Designed for calm daily publishing with clean previews, fast scheduling, and straightforward reporting.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {CORE_CAPABILITIES.map((cap) => {
            const Icon = cap.icon;
            return (
              <div
                key={cap.code}
                className="rounded-3xl bg-[#F7F8FA] border border-gray-200/80 p-6 sm:p-7 hover:bg-white hover:shadow-md transition-all"
              >
                <div className="flex items-center justify-between mb-6">
                  <div className="w-11 h-11 rounded-2xl bg-white border border-gray-200 flex items-center justify-center text-gray-950 shadow-2xs">
                    <Icon className="w-5 h-5 text-[#386646]" />
                  </div>
                  <span className="text-xs font-bold text-gray-400">{cap.code}</span>
                </div>
                <h3 className="text-lg font-bold text-gray-950">{cap.title}</h3>
                <p className="mt-2 text-xs sm:text-sm text-gray-600 leading-relaxed">{cap.summary}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* ================= 4. SUPPORTED CHANNELS SHOWCASE (IG, FB, LINKEDIN, THREADS ONLY) ================= */}
      <section id="channels" className="py-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto border-t border-gray-100">
        <div className="text-center max-w-2xl mx-auto mb-10">
          <span className="text-[11px] font-bold uppercase tracking-widest text-[#386646]">
            Supported Channels
          </span>
          <h2 className="mt-1 text-3xl sm:text-4xl font-extrabold text-gray-950 tracking-tight">
            Connect your channels in seconds
          </h2>
          <p className="mt-2 text-xs sm:text-sm text-gray-600">
            Schedule and track content across Instagram, Facebook, LinkedIn, and Threads from one unified queue.
          </p>
        </div>

        {/* Channel Filter Tabs */}
        <div className="flex flex-wrap items-center justify-center gap-2 mb-8">
          {SUPPORTED_CHANNELS.map((ch, idx) => (
            <button
              key={ch.id}
              type="button"
              onClick={() => setActiveChannelIdx(idx)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                activeChannelIdx === idx
                  ? 'bg-gray-950 text-white border-gray-950 shadow-xs'
                  : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
              }`}
            >
              <PlatformLogo
                platform={ch.id}
                className="w-4 h-4"
              />
              <span>{ch.name}</span>
            </button>
          ))}
        </div>

        {/* Active Channel Detail Panel */}
        <div className="rounded-3xl bg-[#F7F8FA] border border-gray-200/80 p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-4">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold border ${activeChannel.accentBg} ${activeChannel.accentText}`}
            >
              {activeChannel.tag}
            </span>
            <h3 className="text-2xl sm:text-3xl font-extrabold text-gray-950 tracking-tight">
              {activeChannel.headline}
            </h3>
            <p className="text-sm text-gray-600 leading-relaxed max-w-xl">{activeChannel.summary}</p>
            <div className="pt-2">
              <Link
                href={isLoggedIn ? '/connections' : '/login?mode=signup'}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-gray-950 hover:bg-black text-white text-xs font-semibold transition-colors"
              >
                <span>Connect {activeChannel.name}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white rounded-2xl border border-gray-200 p-5 space-y-3 shadow-2xs">
            <div className="flex items-center gap-3 pb-3 border-b border-gray-100">
              <div className="w-10 h-10 rounded-xl bg-gray-50 border border-gray-200 flex items-center justify-center">
                <PlatformLogo platform={activeChannel.id} className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-bold text-gray-950">{activeChannel.name}</div>
                <div className="text-[11px] text-gray-500">Ready to schedule</div>
              </div>
            </div>
            <ul className="space-y-2.5 pt-1">
              {activeChannel.formats.map((formatLabel) => (
                <li key={formatLabel} className="flex items-center gap-2.5 text-xs font-medium text-gray-700">
                  <span className="w-5 h-5 rounded-full bg-[#CAE6D1]/70 text-[#182B1E] flex items-center justify-center shrink-0">
                    <Check className="w-3 h-3 stroke-[2.5]" />
                  </span>
                  <span>{formatLabel}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* ================= 5. WHY PLAN POSTER VS BUFFER & POSTIZ ================= */}
      <section id="compare" className="py-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto border-t border-gray-100">
        <div className="text-center max-w-2xl mx-auto mb-10">
          <span className="text-[11px] font-bold uppercase tracking-widest text-[#386646]">
            Honest Comparison
          </span>
          <h2 className="mt-1 text-3xl sm:text-4xl font-extrabold text-gray-950 tracking-tight">
            Built cleaner than Buffer &amp; Postiz
          </h2>
          <p className="mt-2 text-xs sm:text-sm text-gray-600">
            Save more every month with transparent plans, faster setup, and unlimited publishing on every paid tier.
          </p>
        </div>

        <div className="rounded-3xl border border-gray-200 bg-white overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[640px]">
              <thead>
                <tr className="border-b border-gray-200 bg-[#F7F8FA] text-xs font-bold text-gray-700">
                  <th className="py-4 px-5">What Matters</th>
                  <th className="py-4 px-5 bg-[#CAE6D1]/35 text-[#182B1E]">Plan Poster</th>
                  <th className="py-4 px-5 text-gray-500">Buffer</th>
                  <th className="py-4 px-5 text-gray-500">Postiz</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-xs sm:text-[13px]">
                {COMPARISON_ITEMS.map((row) => (
                  <tr key={row.criterion} className="hover:bg-gray-50/70 transition-colors">
                    <td className="py-4 px-5 font-semibold text-gray-900">{row.criterion}</td>
                    <td className="py-4 px-5 bg-[#CAE6D1]/15 font-semibold text-[#182B1E]">
                      <span className="inline-flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-[#386646] shrink-0 mt-0.5" />
                        <span>
                          {row.criterion === 'Pricing clarity'
                            ? `Free plan + transparent plans from ${billingCurrency === 'USD' ? '$10/mo' : '₹999/mo'}`
                            : row.planPoster}
                        </span>
                      </span>
                    </td>
                    <td className="py-4 px-5 text-gray-500">{row.buffer}</td>
                    <td className="py-4 px-5 text-gray-500">{row.postiz}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* ================= 6. OFFICIAL PRICING SECTION ================= */}
      <section id="pricing" className="py-16 px-4 sm:px-6 lg:px-8 max-w-[1440px] mx-auto border-t border-gray-100">
        <div className="text-center mb-8">
          <span className="text-[11px] font-bold uppercase tracking-widest text-[#386646] block mb-1.5">
            Transparent Plans
          </span>
          <h2 className="text-3xl sm:text-4xl font-extrabold text-gray-950 tracking-tight">
            Simple plans for creators &amp; teams
          </h2>
          <p className="text-xs sm:text-sm text-gray-600 mt-2 max-w-xl mx-auto">
            Start free with 3 connected channels, or unlock unlimited publishing across Instagram, Facebook, LinkedIn, and Threads.
          </p>
        </div>

        {/* Monthly / Yearly & INR / USD Toggles */}
        <div className="flex flex-col items-center justify-center space-y-3 mb-10">
          <div className="flex flex-wrap items-center justify-center gap-3">
            <div className="inline-flex items-center bg-[#F3F4F6] p-1.5 rounded-full border border-gray-200">
              <button
                type="button"
                onClick={() => handleToggleInterval('monthly')}
                className={`px-5 py-2 rounded-full text-xs font-bold transition-all duration-200 ease-out cursor-pointer ${
                  billingInterval === 'monthly'
                    ? 'bg-white text-gray-950 shadow-xs'
                    : 'text-gray-600 hover:text-gray-950'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => handleToggleInterval('yearly')}
                className={`px-5 py-2 rounded-full text-xs font-bold transition-all duration-200 ease-out cursor-pointer ${
                  billingInterval === 'yearly'
                    ? 'bg-[#CAE6D1] text-[#182B1E] shadow-xs'
                    : 'text-gray-600 hover:text-gray-950'
                }`}
              >
                Yearly
              </button>
            </div>

            <div
              role="group"
              aria-label="Currency selector"
              className="inline-flex items-center bg-[#F3F4F6] p-1.5 rounded-full border border-gray-200"
            >
              <button
                type="button"
                onClick={() => setBillingCurrency('INR')}
                aria-pressed={billingCurrency === 'INR'}
                className={`px-5 py-2 rounded-full text-xs font-bold transition-all duration-200 ease-out cursor-pointer ${
                  billingCurrency === 'INR'
                    ? 'bg-white text-gray-950 shadow-xs'
                    : 'text-gray-600 hover:text-gray-950'
                }`}
              >
                INR
              </button>
              <button
                type="button"
                onClick={() => setBillingCurrency('USD')}
                aria-pressed={billingCurrency === 'USD'}
                className={`px-5 py-2 rounded-full text-xs font-bold transition-all duration-200 ease-out cursor-pointer ${
                  billingCurrency === 'USD'
                    ? 'bg-[#CAE6D1] text-[#182B1E] shadow-xs'
                    : 'text-gray-600 hover:text-gray-950'
                }`}
              >
                USD
              </button>
            </div>
          </div>

          {showYearlyToast && (
            <div className="bg-gray-950 text-white text-xs font-semibold px-4 py-2 rounded-full shadow-lg flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#CAE6D1] shrink-0" />
              <span>Your yearly discount has been applied.</span>
              <button
                type="button"
                onClick={() => setShowYearlyToast(false)}
                aria-label="Dismiss message"
                className="text-gray-400 hover:text-white ml-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* 5-Plan Pricing Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4 lg:gap-5 items-stretch">
          {[
            OFFICIAL_PLANS.free,
            OFFICIAL_PLANS.starter,
            OFFICIAL_PLANS.pro,
            OFFICIAL_PLANS.growth,
            OFFICIAL_PLANS.agency,
          ].map((plan) => {
            const isYearly = billingInterval === 'yearly';
            const isPro = plan.isPopular;
            const isGrowth = plan.isBestValue;
            const displayPrice = getPlanDisplayPrice(plan, billingInterval, billingCurrency);

            return (
              <div
                key={plan.id}
                className={`relative flex flex-col justify-between bg-white rounded-3xl p-5 sm:p-6 transition-shadow ${
                  isPro
                    ? 'border-2 border-[#386646] shadow-lg'
                    : isGrowth
                    ? 'border-2 border-gray-950 shadow-md'
                    : 'border border-gray-200 hover:shadow-md'
                }`}
              >
                {isPro && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-[#CAE6D1] text-[#182B1E] border border-[#9CC7A8] text-[10px] font-black tracking-wider uppercase px-3 py-0.5 rounded-full whitespace-nowrap">
                    MOST POPULAR
                  </div>
                )}
                {isGrowth && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-gray-950 text-white text-[10px] font-black tracking-wider uppercase px-3 py-0.5 rounded-full whitespace-nowrap">
                    BEST VALUE
                  </div>
                )}

                <div className="space-y-4">
                  <div>
                    <h3 className="text-lg font-extrabold text-gray-950">{plan.name}</h3>
                    <p className="text-xs text-gray-500 mt-0.5">{plan.tagline}</p>
                  </div>

                  <div className="pt-2 pb-3 border-b border-gray-100">
                    {isYearly && plan.id !== 'free' && displayPrice.normalAnnualFormatted && (
                      <div className="text-xs text-gray-400 line-through tabular-nums transition-colors duration-200">
                        {displayPrice.normalAnnualFormatted}/year
                      </div>
                    )}
                    <div className="flex items-baseline gap-1">
                      <span className="text-3xl font-black text-gray-950 tabular-nums transition-colors duration-200">
                        {displayPrice.priceFormatted}
                      </span>
                      <span className="text-xs font-semibold text-gray-500">{displayPrice.periodLabel}</span>
                    </div>
                    {isYearly && plan.id !== 'free' && displayPrice.savingsFormatted && (
                      <div className="mt-1.5">
                        <span className="inline-flex items-center text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#CAE6D1]/65 text-[#182B1E] tabular-nums transition-colors duration-200">
                          Save {displayPrice.savingsFormatted} yearly
                        </span>
                      </div>
                    )}
                    <p className="text-[11px] text-gray-400 mt-1">
                      {plan.id === 'free'
                        ? 'Free forever'
                        : isYearly
                        ? `Billed yearly in ${billingCurrency}`
                        : `Billed monthly in ${billingCurrency}`}
                    </p>
                  </div>

                  <div className="bg-[#F7F8FA] rounded-2xl p-3.5 border border-gray-100 space-y-2">
                    <div>
                      <div className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">
                        Connected Channels
                      </div>
                      <div className="text-sm font-extrabold text-gray-950">{plan.channelsLimit} Channels</div>
                    </div>
                    <div className="pt-2 border-t border-gray-200/70">
                      <div className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">
                        Monthly Posts
                      </div>
                      <div className="text-sm font-extrabold text-[#182B1E]">
                        {plan.id === 'free' ? '10 posts / month' : 'Unlimited posts'}
                      </div>
                    </div>
                  </div>

                  <ul className="space-y-2 pt-1">
                    {plan.features.map((feat, idx) => (
                      <li key={idx} className="flex items-start text-xs text-gray-700 leading-normal">
                        <Check className="w-4 h-4 mr-2 shrink-0 mt-0.5 text-[#386646]" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-6">
                  <Link
                    href={plan.id === 'free' ? '/login?mode=signup' : '/pricing'}
                    className={`w-full py-2.5 px-4 rounded-full text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                      isPro
                        ? 'bg-[#CAE6D1] hover:bg-[#B5D9BF] text-[#182B1E]'
                        : plan.id === 'free'
                        ? 'bg-gray-100 hover:bg-gray-200 text-gray-950'
                        : 'bg-gray-950 hover:bg-black text-white'
                    }`}
                  >
                    <span>{plan.id === 'free' ? 'Get Started Free' : `Choose ${plan.name}`}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-10 text-center text-xs text-gray-500 space-y-2">
          <p className="flex items-center justify-center flex-wrap gap-x-5 gap-y-2 font-medium">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#386646]" />
              Direct channel connections
            </span>
            <span>·</span>
            <span>Unlimited publishing on all paid plans</span>
            <span>·</span>
            <span>Cancel anytime</span>
          </p>
        </div>
      </section>

      {/* ================= 7. PLAIN-ENGLISH FAQ ACCORDION ================= */}
      <section id="faq" className="py-16 px-4 sm:px-6 lg:px-8 max-w-3xl mx-auto border-t border-gray-100">
        <div className="text-center mb-10">
          <span className="text-[11px] font-bold uppercase tracking-widest text-[#386646] block mb-1.5">
            Common Questions
          </span>
          <h2 className="text-3xl font-extrabold text-gray-950 tracking-tight">
            Frequently Asked Questions
          </h2>
        </div>

        <div className="space-y-3">
          {LANDING_FAQS.map((item, idx) => {
            const isOpen = openFaqIdx === idx;
            return (
              <div
                key={item.q}
                className="rounded-2xl border border-gray-200 bg-white overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="w-full px-5 py-4 flex items-center justify-between text-left gap-4 hover:bg-gray-50/80 transition-colors cursor-pointer"
                >
                  <span className="text-sm font-bold text-gray-950">{item.q}</span>
                  <ChevronDown
                    className={`w-4 h-4 text-gray-500 shrink-0 transition-transform duration-200 ${
                      isOpen ? 'rotate-180 text-gray-950' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="px-5 pb-4 text-xs sm:text-sm text-gray-600 leading-relaxed border-t border-gray-100 pt-3">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* ================= 8. ARCHITECTURAL FOOTER WITH MONUMENTAL THEME WORDMARK ================= */}
      <footer className="px-4 sm:px-6 pb-8 sm:pb-12 pt-8 max-w-7xl mx-auto">
        <div className="rounded-[28px] bg-[#F7F8FA] border border-gray-200/80 pt-8 px-6 pb-4 sm:pt-12 sm:px-10 sm:pb-6 relative overflow-hidden">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8 pb-8 relative z-10">
            <div className="space-y-3">
              <PlanPosterLogo size="sm" />
              <p className="text-xs text-gray-600 leading-relaxed">
                Plan Poster helps creators and brand teams schedule posts, customize formats, and grow across Instagram, Facebook, LinkedIn, and Threads.
              </p>
            </div>

            <div className="space-y-2 text-xs">
              <p className="font-bold text-gray-950">Product</p>
              <ul className="space-y-1.5 text-gray-600">
                <li>
                  <a href="#features" className="hover:text-black transition-colors">
                    Visual Calendar
                  </a>
                </li>
                <li>
                  <a href="#channels" className="hover:text-black transition-colors">
                    Supported Channels
                  </a>
                </li>
                <li>
                  <a href="#compare" className="hover:text-black transition-colors">
                    Compare Plans
                  </a>
                </li>
                <li>
                  <a href="#pricing" className="hover:text-black transition-colors">
                    Pricing
                  </a>
                </li>
              </ul>
            </div>

            <div className="space-y-2 text-xs">
              <p className="font-bold text-gray-950">Trust &amp; Legal</p>
              <ul className="space-y-1.5 text-gray-600">
                <li>
                  <Link href="/privacy" className="hover:text-black transition-colors">
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link href="/terms" className="hover:text-black transition-colors">
                    Terms of Service
                  </Link>
                </li>
                <li>
                  <Link href="/security" className="hover:text-black transition-colors">
                    Security Overview
                  </Link>
                </li>
                <li>
                  <Link href="/legal" className="hover:text-black transition-colors">
                    Legal Center
                  </Link>
                </li>
                <li>
                  <Link href="/sitemap" className="hover:text-black transition-colors">
                    Sitemap
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-2 text-xs">
              <p className="font-bold text-gray-950">Follow us</p>
              <div className="flex items-center gap-2 pt-1">
                {[
                  {
                    platform: 'instagram' as const,
                    title: 'Instagram',
                    href: 'https://www.instagram.com/planposteroffical/',
                  },
                  {
                    platform: 'facebook' as const,
                    title: 'Facebook',
                    href: 'https://www.facebook.com/profile.php?id=61596309425906',
                  },
                  {
                    platform: 'linkedin' as const,
                    title: 'LinkedIn',
                    href: 'https://www.linkedin.com/company/145441582/',
                  },
                  {
                    platform: 'threads' as const,
                    title: 'Threads',
                    href: 'https://www.threads.com/@planposteroffical',
                  },
                ].map((social) => (
                  <a
                    key={social.platform}
                    href={social.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-8 h-8 rounded-full bg-white hover:bg-gray-100 border border-gray-200 flex items-center justify-center transition-colors"
                    title={social.title}
                    aria-label={social.title}
                  >
                    <PlatformLogo platform={social.platform} className="w-4 h-4" />
                  </a>
                ))}
              </div>
            </div>
          </div>

          <div className="relative z-10 py-4 border-t border-gray-200/80 flex flex-col sm:flex-row items-center justify-between text-[11px] text-gray-500 gap-2">
            <span>&copy; 2026 Plan Poster Technologies Inc. All rights reserved.</span>
            <div className="flex items-center space-x-3">
              <Link href="/privacy" className="hover:text-black transition-colors">
                Privacy
              </Link>
              <span>·</span>
              <Link href="/terms" className="hover:text-black transition-colors">
                Terms
              </Link>
              <span>·</span>
              <Link href="/security" className="hover:text-black transition-colors">
                Security
              </Link>
              <span>·</span>
              <Link href="/legal" className="hover:text-black transition-colors">
                Legal Hub
              </Link>
              <span>·</span>
              <Link href="/sitemap" className="hover:text-black transition-colors">
                Sitemap
              </Link>
            </div>
          </div>

          {/* Monumental Full-Width Theme Brand Wordmark */}
          <div
            ref={footerWordmarkBoxRef}
            aria-hidden="true"
            className="w-full pt-5 sm:pt-7 pb-2 overflow-hidden pointer-events-none select-none flex items-center justify-center"
            style={{ containerType: 'inline-size' }}
          >
            <div
              ref={footerWordmarkTextRef}
              className="inline-block whitespace-nowrap font-black tracking-[-0.035em] leading-[0.92]"
              style={{ fontSize: 'clamp(42px, 16.2cqw, 195px)' }}
            >
              <span className="text-[#182B1E]">Plan </span>
              <span className="text-[#54A673]">Poster</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
