'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Sparkles,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Zap,
  Share2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Check,
  Eye,
  Lightbulb,
} from 'lucide-react';
import { PlatformLogo } from '@/components/SocialIcons';
import { PlanPosterLogo, PlanPosterIcon } from '@/components/PlanPosterLogo';
import { OFFICIAL_PLANS, BillingInterval } from '@/lib/pricing-config';

// Supported channels for integration arc
const INTEGRATION_PLATFORMS = [
  {
    id: 'youtube',
    name: 'YouTube Studio API',
    subtitle: 'Direct 4K video uploads, custom thumbnail frame extraction, tags & official analytics',
    badge: 'Official Partner API',
    color: '#FF0000',
    capabilities: 'Shorts • Long-Form • Thumbnails • COPPA',
  },
  {
    id: 'instagram',
    name: 'Instagram Professional',
    subtitle: 'Direct feed scheduling, automatic 9:16 reels, carousels, and first-comment auto-pinning',
    badge: 'Meta Graph v20.0',
    color: '#E4405F',
    capabilities: 'Reels • Carousels • Single Photo • Insights',
  },
  {
    id: 'facebook',
    name: 'Facebook Pages API',
    subtitle: 'Multi-page publishing, HD video reels, link previews, and engagement tracking',
    badge: 'Meta Graph v20.0',
    color: '#1877F2',
    capabilities: 'Business Pages • Creator Profiles • Video Feed',
  },
  {
    id: 'linkedin',
    name: 'LinkedIn REST API',
    subtitle: 'Company page & personal profile updates, technical articles, and rich document carousels',
    badge: 'Community Management API',
    color: '#0A66C2',
    capabilities: 'Company Updates • Article Sharing • Analytics',
  },
  {
    id: 'tiktok',
    name: 'TikTok Direct Share',
    subtitle: 'Vertical 9:16 video publishing, sound hooks, and creator analytics',
    badge: 'Direct Share API',
    color: '#000000',
    capabilities: 'Vertical Reels • Video Hooks • Reach Metrics',
  },
];

// Testimonials data for the Envelope showcase
const TESTIMONIALS = [
  {
    name: 'Sarah Mitchell',
    role: 'Head of Content at Nova Studios',
    avatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=160&auto=format&fit=crop&q=80',
    rating: 5.0,
    quote:
      'Plan Poster has completely streamlined our video distribution. What used to take our agency 3 hours across 5 open tabs every morning now takes 3 minutes. The custom thumbnail frame extractor for YouTube alone is worth the subscription.',
  },
  {
    name: 'James Carter',
    role: 'YouTube Creator & Founder (180K Subs)',
    avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=160&auto=format&fit=crop&q=80',
    rating: 5.0,
    quote:
      'The platform is incredibly smooth and easy to use. The autonomous scheduler publishes faithfully even when my laptop is shut. Our cross-platform impressions grew by 240% in our first 60 days.',
  },
  {
    name: 'Elena Rostova',
    role: 'Growth Marketing Director at ScaleFlow',
    avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=160&auto=format&fit=crop&q=80',
    rating: 5.0,
    quote:
      'The multi-tenant workspace separation is a lifesaver for managing client brand accounts. No token expiration panics, no broken aspect ratios—everything publishes deterministically.',
  },
];

const FAQS = [
  {
    q: 'Do I need to keep my laptop open or browser tab running for posts to publish?',
    a: 'No. Plan Poster runs an autonomous background scheduling daemon that continuously monitors scheduled queues every 10 seconds. Once scheduled, your post dispatches deterministically to the target networks on time, even if your device is completely powered down.',
  },
  {
    q: 'How does YouTube, Instagram, and Facebook connection work?',
    a: 'We integrate with official Google YouTube Data API v3 and Meta Graph API v20.0 using OAuth 2.0. In one click, you approve access, and Plan Poster discovers all verified YouTube channels, Instagram accounts, and Facebook Pages you manage with official long-lived security tokens.',
  },
  {
    q: 'Are my client workspaces isolated from other accounts?',
    a: 'Yes, 100%. Every user account is bound to a dedicated workspace ID in Supabase PostgreSQL with strict Row-Level Security. Connected credentials, drafts, media, and scheduler queues are completely isolated to guarantee zero cross-tenant leakage.',
  },
  {
    q: 'How does the YouTube custom thumbnail frame extractor work?',
    a: 'When you upload a video in the Plan Poster Studio composer, our client-side video processor extracts timestamped video frames across the video and offers an interactive scrubber so you can choose any exact second of your video as the official thumbnail, or upload your own 16:9 image.',
  },
  {
    q: 'Where are my media attachments and images stored?',
    a: 'Images and videos are stored in dedicated cloud storage with permanent Content-Type headers, ensuring instant previews and flawless delivery to YouTube, Meta, and LinkedIn.',
  },
];

function IntegrationShowcase() {
  const [activeIntegrationIndex, setActiveIntegrationIndex] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setActiveIntegrationIndex((prev) => (prev + 1) % INTEGRATION_PLATFORMS.length);
    }, 4500);
    return () => clearInterval(timer);
  }, []);

  const activeIntegration = INTEGRATION_PLATFORMS[activeIntegrationIndex];

  return (
    <div className="relative pt-16 pb-8 max-w-2xl mx-auto">
      {/* Subtle curved arc baseline */}
      <div className="flex items-center justify-center gap-3 sm:gap-6">
        {INTEGRATION_PLATFORMS.map((platform, idx) => {
          const isActive = idx === activeIntegrationIndex;
          const distance = Math.abs(idx - 2);
          const translateY =
            distance === 0 ? '-translate-y-4 scale-110' : distance === 1 ? '-translate-y-1' : 'translate-y-3 opacity-60';

          return (
            <button
              key={platform.id}
              type="button"
              onClick={() => setActiveIntegrationIndex(idx)}
              className={`w-16 h-16 sm:w-20 sm:h-20 rounded-3xl bg-white border-2 flex items-center justify-center transition-all duration-300 cursor-pointer shadow-sm ${translateY} ${
                isActive
                  ? 'border-gray-900 ring-4 ring-gray-100 shadow-lg'
                  : 'border-gray-200/80 hover:border-gray-400'
              }`}
              title={platform.name}
            >
              <PlatformLogo platform={platform.id as any} className="w-8 h-8 sm:w-10 sm:h-10" />
            </button>
          );
        })}
      </div>

      {/* Active Platform Information Card */}
      <div className="mt-8 p-6 bg-white rounded-3xl border border-gray-200/80 shadow-xs max-w-md mx-auto transition-all">
        <div className="inline-flex items-center space-x-1.5 px-3 py-0.5 rounded-full bg-gray-100 text-gray-700 text-[10px] font-bold uppercase tracking-wider mb-2">
          <span>{activeIntegration.badge}</span>
        </div>
        <h4 className="text-base font-bold text-gray-900">{activeIntegration.name}</h4>
        <p className="text-xs text-gray-500 mt-1 leading-relaxed">
          {activeIntegration.subtitle}
        </p>
        <div className="mt-3 text-[11px] font-mono text-[#1F3A28] font-semibold">
          ✓ {activeIntegration.capabilities}
        </div>
      </div>
    </div>
  );
}

function TestimonialsShowcase() {
  const [activeTestimonialIndex, setActiveTestimonialIndex] = useState(0);
  const current = TESTIMONIALS[activeTestimonialIndex];

  return (
    <div className="relative mt-12 max-w-lg mx-auto">
      <div className="relative bg-white border-2 border-gray-200 rounded-3xl p-6 sm:p-8 shadow-lg text-center transition-all">
        <div className="w-16 h-16 rounded-full overflow-hidden mx-auto mb-3 border-2 border-white shadow-md bg-gray-100">
          <img
            src={current.avatar}
            alt={current.name}
            loading="lazy"
            decoding="async"
            width={64}
            height={64}
            onError={(e) => {
              const target = e.target as HTMLImageElement;
              target.onerror = null;
              target.src = '/images/default-avatar.png';
            }}
            className="w-full h-full object-cover"
          />
        </div>

        <h4 className="text-sm font-bold text-gray-900">{current.name}</h4>
        <p className="text-[11px] text-gray-500">{current.role}</p>

        <div className="flex items-center justify-center space-x-1 mt-2 text-amber-400">
          {[...Array(5)].map((_, i) => (
            <span key={i} className="text-sm">★</span>
          ))}
          <span className="text-xs font-bold text-gray-700 ml-1">5.0</span>
        </div>

        <p className="mt-4 text-xs sm:text-sm text-gray-600 leading-relaxed italic">
          &ldquo;{current.quote}&rdquo;
        </p>

        <div className="mt-6 pt-4 border-t border-gray-100 flex items-center justify-center space-x-3">
          <button
            type="button"
            onClick={() =>
              setActiveTestimonialIndex((prev) =>
                prev === 0 ? TESTIMONIALS.length - 1 : prev - 1
              )
            }
            className="w-8 h-8 rounded-full border border-gray-200 bg-gray-50 hover:bg-gray-100 text-gray-700 flex items-center justify-center cursor-pointer transition-colors shadow-2xs"
            title="Previous testimonial"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <div className="flex items-center space-x-1.5">
            {TESTIMONIALS.map((_, i) => (
              <button
                key={i}
                onClick={() => setActiveTestimonialIndex(i)}
                aria-label={`View testimonial ${i + 1}`}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  i === activeTestimonialIndex ? 'w-5 bg-gray-900' : 'w-1.5 bg-gray-300'
                }`}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={() =>
              setActiveTestimonialIndex((prev) => (prev + 1) % TESTIMONIALS.length)
            }
            className="w-8 h-8 rounded-full border border-gray-200 bg-gray-50 hover:bg-gray-100 text-gray-700 flex items-center justify-center cursor-pointer transition-colors shadow-2xs"
            title="Next testimonial"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

function FaqAccordionSection() {
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  return (
    <div className="space-y-3">
      {FAQS.map((faq, index) => {
        const isOpen = openFaqIndex === index;
        return (
          <div
            key={index}
            className="rounded-2xl bg-white border border-gray-200/80 overflow-hidden transition-colors shadow-2xs"
          >
            <button
              onClick={() => setOpenFaqIndex(isOpen ? null : index)}
              className="w-full p-5 text-left flex items-center justify-between text-sm font-bold text-gray-900 hover:text-black transition-colors cursor-pointer"
            >
              <span>{faq.q}</span>
              <ChevronDown
                className={`w-4 h-4 text-gray-500 transition-transform ${
                  isOpen ? 'rotate-180 text-black' : ''
                }`}
              />
            </button>
            {isOpen && (
              <div className="px-5 pb-5 text-xs text-gray-600 leading-relaxed border-t border-gray-100 pt-3">
                {faq.a}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default function LandingPage() {
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [billingInterval, setBillingInterval] = useState<BillingInterval>('monthly');
  const [showYearlyToast, setShowYearlyToast] = useState(false);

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

  // Check if user is already authenticated without pulling Supabase SDK for cold anonymous visitors
  useEffect(() => {
    try {
      const rawGuest = localStorage.getItem('pb_guest_session');
      if (rawGuest) {
        const parsedGuest = JSON.parse(rawGuest);
        if (parsedGuest) {
          queueMicrotask(() => setCurrentUser(parsedGuest));
          return;
        }
      }
    } catch {}

    if (typeof document === 'undefined' || !document.cookie.includes('pb_auth_session=1')) {
      return;
    }

    let unsubscribe: (() => void) | undefined;
    import('@/lib/supabase')
      .then(({ supabase }) => {
        if (!supabase) return;
        supabase.auth.getSession().then(({ data: { session } }) => {
          if (session?.user) {
            setCurrentUser(session.user);
          }
        });
        const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
          setCurrentUser(session?.user || null);
        });
        unsubscribe = () => listener.subscription.unsubscribe();
      })
      .catch(() => {});

    return () => {
      unsubscribe?.();
    };
  }, []);

  // Scale footer brand wordmark edge-to-edge across every viewport width cleanly
  const footerWordmarkBoxRef = useRef<HTMLDivElement>(null);
  const footerWordmarkTextRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const box = footerWordmarkBoxRef.current;
    const textEl = footerWordmarkTextRef.current;
    if (!box || !textEl) return;

    let rafId = 0;
    const fitWordmark = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const availableWidth = box.clientWidth;
        if (availableWidth <= 0) return;
        const probeSize = 100;
        textEl.style.fontSize = `${probeSize}px`;
        const measuredWidth = textEl.getBoundingClientRect().width;
        if (measuredWidth > 0) {
          const fitted = Math.floor(probeSize * (availableWidth / measuredWidth) * 0.985 * 10) / 10;
          textEl.style.fontSize = `${fitted}px`;
        }
      });
    };

    fitWordmark();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fitWordmark) : null;
    ro?.observe(box);
    document.fonts?.ready?.then(fitWordmark).catch(() => {});

    return () => {
      cancelAnimationFrame(rafId);
      ro?.disconnect();
    };
  }, []);

  return (
    <div className="min-h-screen bg-[#fafafa] text-gray-900 font-sans selection:bg-gray-900 selection:text-white relative overflow-x-hidden">
      {/* ================= 1. FLOATING PILL NAVBAR (Inspired by Reference Video) ================= */}
      <div className="fixed top-4 left-0 right-0 z-50 px-4 pointer-events-none">
        <nav className="max-w-4xl mx-auto bg-white/95 md:bg-white/90 md:backdrop-blur-md border border-gray-200/80 rounded-full px-5 py-2.5 shadow-sm shadow-gray-200/50 flex items-center justify-between pointer-events-auto transition-all">
          {/* Logo */}
          <PlanPosterLogo size="sm" href="/" />

          {/* Navigation Items */}
          <div className="hidden md:flex items-center space-x-7 text-xs font-semibold text-gray-600">
            <a href="#features" className="hover:text-black transition-colors">
              Product
            </a>
            <a href="#features" className="hover:text-black transition-colors">
              Features
            </a>
            <a href="#integrations" className="hover:text-black transition-colors">
              Channels
            </a>
            <a href="#pricing" className="hover:text-black transition-colors">
              Pricing
            </a>
            <a href="#faq" className="hover:text-black transition-colors">
              FAQ
            </a>
          </div>

          {/* Right Action Button */}
          <div className="flex items-center space-x-3">
            {currentUser ? (
              <Link
                href="/dashboard"
                className="px-4 py-1.5 rounded-full text-xs font-bold bg-black hover:bg-gray-800 text-white flex items-center space-x-1.5 shadow-xs transition-all cursor-pointer"
              >
                <span>Dashboard</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="px-3 py-1.5 rounded-full text-xs font-semibold text-gray-700 hover:text-black transition-colors"
                >
                  Sign in
                </Link>
                <Link
                  href="/login?mode=signup"
                  className="px-4 py-1.5 rounded-full text-xs font-bold bg-black hover:bg-gray-800 text-white flex items-center space-x-1.5 shadow-xs hover:shadow-md transition-all cursor-pointer"
                >
                  <span>Start Free</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </>
            )}
          </div>
        </nav>
      </div>

      {/* ================= 2. HERO SECTION WITH CONNECTED NODE NETWORK (Video Frame 00:00) ================= */}
      <section className="pt-32 pb-20 px-6 max-w-5xl mx-auto text-center relative">
        {/* Lightweight Ambient Glow (no GPU blur filter on mobile) */}
        <div className="absolute top-12 left-1/2 -translate-x-1/2 w-[26rem] h-[26rem] rounded-full -z-10 pointer-events-none bg-[radial-gradient(circle,rgba(202,230,209,0.5)_0%,rgba(255,255,255,0)_70%)]" />

        {/* Central Interactive Node with Bus Connection Lines (Frame 00:00 visual recreated) */}
        <div className="relative w-full max-w-xl mx-auto h-56 mb-8 flex items-center justify-center">
          {/* SVG Connection Lines / Circuit Network */}
          <svg
            className="absolute inset-0 w-full h-full pointer-events-none stroke-gray-200/90"
            viewBox="0 0 576 224"
            fill="none"
          >
            {/* Left Connections */}
            <path d="M 288 112 C 220 112, 180 40, 100 40" strokeWidth="1.5" strokeDasharray="3 3" />
            <path d="M 288 112 C 200 112, 170 112, 80 112" strokeWidth="1.5" />
            <path d="M 288 112 C 210 112, 180 184, 110 184" strokeWidth="1.5" strokeDasharray="4 4" />

            {/* Right Connections */}
            <path d="M 288 112 C 356 112, 396 40, 476 40" strokeWidth="1.5" strokeDasharray="3 3" />
            <path d="M 288 112 C 376 112, 406 112, 496 112" strokeWidth="1.5" />
            <path d="M 288 112 C 366 112, 396 184, 466 184" strokeWidth="1.5" strokeDasharray="4 4" />
          </svg>

          {/* Central Main Hub Squircle Card */}
          <div className="relative z-10 w-20 h-20 sm:w-24 sm:h-24 rounded-3xl bg-gradient-to-tr from-purple-600 via-indigo-600 to-purple-500 text-white shadow-xl shadow-purple-500/25 flex items-center justify-center transform hover:scale-105 transition-transform duration-300">
            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-white/20 flex items-center justify-center border border-white/30 shadow-inner">
              <Check className="w-6 h-6 sm:w-7 sm:h-7 stroke-[3] text-white" />
            </div>
          </div>

          {/* Floating Orbit Node 1: Top Left (AI Lightbulb) */}
          <div className="absolute top-2 left-16 sm:left-20 w-11 h-11 rounded-2xl bg-amber-400 text-amber-950 shadow-md shadow-amber-400/25 flex items-center justify-center sm:animate-bounce [animation-duration:3.2s] motion-reduce:animate-none">
            <Lightbulb className="w-5 h-5 fill-amber-950/20" />
          </div>

          {/* Floating Orbit Node 2: Mid Left (Creator Avatar) */}
          <div className="absolute top-1/2 -translate-y-1/2 left-4 sm:left-8 w-12 h-12 rounded-2xl bg-white p-0.5 shadow-md border border-gray-100">
            <img
              src="https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=120&auto=format&fit=crop&q=80"
              alt="Creator"
              loading="lazy"
              decoding="async"
              fetchPriority="low"
              width={48}
              height={48}
              onError={(e) => {
                const target = e.target as HTMLImageElement;
                target.onerror = null;
                target.src = '/images/default-avatar.png';
              }}
              className="w-full h-full object-cover rounded-[14px]"
            />
          </div>

          {/* Floating Orbit Node 3: Bottom Left (Social Cyan Pill) */}
          <div className="absolute bottom-2 left-18 sm:left-24 w-11 h-11 rounded-2xl bg-cyan-400 text-white shadow-md shadow-cyan-400/25 flex items-center justify-center sm:animate-bounce [animation-duration:3.8s] motion-reduce:animate-none">
            <Share2 className="w-5 h-5" />
          </div>

          {/* Floating Orbit Node 4: Top Right (YouTube Red Bolt) */}
          <div className="absolute top-2 right-16 sm:right-20 w-11 h-11 rounded-2xl bg-red-600 text-white shadow-md shadow-red-600/25 flex items-center justify-center sm:animate-bounce [animation-duration:3.4s] motion-reduce:animate-none">
            <Zap className="w-5 h-5 fill-white" />
          </div>

          {/* Floating Orbit Node 5: Mid Right (Real-time Vision Glasses) */}
          <div className="absolute top-1/2 -translate-y-1/2 right-4 sm:right-8 w-12 h-12 rounded-2xl bg-white shadow-md border border-gray-100 flex items-center justify-center text-gray-800">
            <Eye className="w-6 h-6 stroke-[2]" />
          </div>

          {/* Floating Orbit Node 6: Bottom Right (Creator Portrait) */}
          <div className="absolute bottom-2 right-18 sm:right-24 w-11 h-11 rounded-2xl bg-white p-0.5 shadow-md border border-gray-100">
            <img
              src="https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=120&auto=format&fit=crop&q=80"
              alt="Creator"
              loading="lazy"
              decoding="async"
              fetchPriority="low"
              width={44}
              height={44}
              onError={(e) => {
                const target = e.target as HTMLImageElement;
                target.onerror = null;
                target.src = '/images/default-avatar.png';
              }}
              className="w-full h-full object-cover rounded-[14px]"
            />
          </div>
        </div>

        {/* Big Bold Headline */}
        <h1 className="text-4xl sm:text-6xl lg:text-7xl font-extrabold tracking-tight text-gray-900 leading-[1.08]">
          All-in-one social<br />
          <span className="text-gray-900">publishing platform</span>
        </h1>

        {/* Clean Subtitle */}
        <p className="mt-5 text-sm sm:text-base text-gray-600 max-w-xl mx-auto leading-relaxed">
          Plan Poster is a modern, all-in-one social media publishing platform designed to perfectly schedule,
          adapt, and grow across YouTube, Instagram, Facebook, and LinkedIn.
        </p>

        {/* CTA Button Group */}
        <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
          <Link
            href="/login?mode=signup"
            className="w-full sm:w-auto px-7 py-3 rounded-full text-xs font-bold bg-red-600 hover:bg-red-700 active:scale-[0.98] text-white flex items-center justify-center space-x-2 shadow-md shadow-red-600/20 transition-all cursor-pointer"
          >
            <span>Get Started Free</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>

          <a
            href="#features"
            className="w-full sm:w-auto px-6 py-3 rounded-full text-xs font-bold bg-white hover:bg-gray-50 border border-gray-200 text-gray-800 flex items-center justify-center space-x-2 transition-all cursor-pointer shadow-2xs"
          >
            <span>Explore Studio Features</span>
          </a>
        </div>

        {/* Trust Badges */}
        <div className="mt-8 flex flex-wrap items-center justify-center gap-4 text-xs text-gray-500 font-medium">
          <span className="flex items-center space-x-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#386646]" />
            <span>No credit card required</span>
          </span>
          <span className="text-gray-300">•</span>
          <span className="flex items-center space-x-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#386646]" />
            <span>Official Google &amp; Meta OAuth 2.0</span>
          </span>
          <span className="text-gray-300">•</span>
          <span className="flex items-center space-x-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#386646]" />
            <span>100% Isolated Client Workspaces</span>
          </span>
        </div>
      </section>

      {/* ================= 3. BENTO GRID: "BUILT FOR EVERYONE" (Video Frame 00:04 - 00:06) ================= */}
      <section id="features" className="py-20 px-6 max-w-6xl mx-auto">
        <div className="text-center mb-14">
          <h2 className="text-3xl sm:text-5xl font-black text-gray-900 tracking-tight">
            Built for everyone
          </h2>
          <p className="mt-2 text-xs sm:text-sm text-gray-500 max-w-lg mx-auto">
            Thousands of creators, from solo podcasters to global digital agencies, use Plan Poster to automate publishing.
          </p>
        </div>

        {/* Bento Grid (Exactly matching 3 top cards + 2 wide bottom cards from reference) */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
          {/* Card 1: Visual Bar Chart / Analytics Report */}
          <div className="bg-white rounded-3xl border border-gray-200/80 p-6 shadow-xs flex flex-col justify-between hover:shadow-md transition-shadow">
            <div>
              {/* Graphic Preview */}
              <div className="h-36 bg-gray-50 rounded-2xl p-4 border border-gray-100 flex flex-col justify-between mb-5">
                <div className="flex items-center justify-between text-[11px] font-bold text-gray-700">
                  <span>Reach Report</span>
                  <span className="text-[#386646] font-mono">+38.4%</span>
                </div>
                {/* Visual bar chart columns */}
                <div className="flex items-end justify-between h-20 px-2 gap-2">
                  {[35, 60, 45, 80, 65, 95, 75].map((height, i) => (
                    <div key={i} className="flex-1 flex flex-col items-center gap-1">
                      <div
                        style={{ height: `${height}%` }}
                        className={`w-full rounded-t-md transition-all ${
                          i === 5 ? 'bg-red-500' : 'bg-red-200'
                        }`}
                      />
                    </div>
                  ))}
                </div>
              </div>

              <h3 className="text-base font-bold text-gray-900">For video creators</h3>
              <p className="text-xs text-gray-500 mt-1.5 leading-relaxed">
                Dedicated YouTube Studio composer with custom thumbnail frame extraction, tags, and COPPA settings.
              </p>
            </div>
          </div>

          {/* Card 2: Interactive Real-Time Pills */}
          <div className="bg-white rounded-3xl border border-gray-200/80 p-6 shadow-xs flex flex-col justify-between hover:shadow-md transition-shadow">
            <div>
              {/* Graphic Preview */}
              <div className="h-36 bg-gray-50 rounded-2xl p-4 border border-gray-100 flex flex-col items-center justify-center space-y-2 mb-5">
                <div className="inline-flex items-center space-x-2 px-3 py-1.5 rounded-full bg-white border border-gray-200 shadow-2xs text-xs font-bold text-gray-800">
                  <Zap className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                  <span>Track Performance in Real Time</span>
                </div>
                <div className="inline-flex items-center space-x-2 px-3 py-1.5 rounded-full bg-[#CAE6D1]/65 border border-[#A4CEB0] text-xs font-bold text-[#1F3A28]">
                  <Clock className="w-3.5 h-3.5 text-[#386646]" />
                  <span>Scheduled for 8:00 PM</span>
                </div>
              </div>

              <h3 className="text-base font-bold text-gray-900">For managers &amp; leaders</h3>
              <p className="text-xs text-gray-500 mt-1.5 leading-relaxed">
                Schedule multi-platform campaigns ahead of time with frame-accurate calendar queues and automatic execution.
              </p>
            </div>
          </div>

          {/* Card 3: Compliant Stacked Official APIs */}
          <div className="bg-white rounded-3xl border border-gray-200/80 p-6 shadow-xs flex flex-col justify-between hover:shadow-md transition-shadow">
            <div>
              {/* Graphic Preview */}
              <div className="h-36 bg-gray-50 rounded-2xl p-4 border border-gray-100 flex items-center justify-center mb-5">
                <div className="relative w-24 h-24">
                  <div className="absolute inset-0 rounded-2xl bg-purple-100 border border-purple-200 transform -rotate-6" />
                  <div className="absolute inset-0 rounded-2xl bg-white border border-gray-200 shadow-xs flex items-center justify-center transform rotate-3">
                    <ShieldCheck className="w-8 h-8 text-purple-600" />
                  </div>
                </div>
              </div>

              <h3 className="text-base font-bold text-gray-900">For legal &amp; agency teams</h3>
              <p className="text-xs text-gray-500 mt-1.5 leading-relaxed">
                Plan Poster adheres 100% to official platform terms of service. No scrapers, zero risk of account bans.
              </p>
            </div>
          </div>
        </div>

        {/* Bottom 2 Bento Cards (1 Wide + 1 Circular Orbit) */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Card 4 (Wide 2-col): All channel data at once */}
          <div className="md:col-span-2 bg-white rounded-3xl border border-gray-200/80 p-6 sm:p-7 shadow-xs hover:shadow-md transition-shadow">
            {/* Visual Table of Connected Accounts */}
            <div className="bg-gray-50/80 rounded-2xl p-4 border border-gray-100 mb-5 overflow-x-auto">
              <div className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-3">
                Connected Social Destinations
              </div>
              <div className="space-y-2">
                {[
                  { name: 'U NOS AI', platform: 'youtube', followers: '18.4K', status: 'Connected' },
                  { name: 'U NOS Digital Marketing', platform: 'facebook', followers: '42.1K', status: 'Active' },
                  { name: '@image_rescaler', platform: 'instagram', followers: '12.8K', status: 'Active' },
                ].map((ch, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between p-2.5 bg-white rounded-xl border border-gray-200/70 text-xs"
                  >
                    <div className="flex items-center space-x-2.5">
                      <PlatformLogo platform={ch.platform as any} className="w-4 h-4" />
                      <span className="font-bold text-gray-900">{ch.name}</span>
                    </div>
                    <div className="flex items-center space-x-3 text-[11px] text-gray-500">
                      <span>{ch.followers} subscribers</span>
                      <span className="px-2 py-0.5 rounded-full bg-[#CAE6D1]/65 text-[#1F3A28] font-bold border border-[#A4CEB0]">
                        {ch.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <h3 className="text-base font-bold text-gray-900">All channel data at once</h3>
            <p className="text-xs text-gray-500 mt-1 leading-relaxed">
              Connect accounts once via official OAuth. Secure automated token refresh keeps your scheduling uninterrupted.
            </p>
          </div>

          {/* Card 5 (1-col): Team & Orbit Wheel */}
          <div className="bg-white rounded-3xl border border-gray-200/80 p-6 sm:p-7 shadow-xs flex flex-col justify-between hover:shadow-md transition-shadow">
            <div>
              {/* Circular Orbit Wheel (Visual from Frame 00:06) */}
              <div className="h-36 bg-gray-50 rounded-2xl p-4 border border-gray-100 flex items-center justify-center relative mb-5 overflow-hidden">
                <div className="w-24 h-24 rounded-full border border-dashed border-gray-300 flex items-center justify-center relative sm:animate-[spin_20s_linear_infinite] motion-reduce:animate-none">
                  <div className="w-8 h-8 rounded-full bg-white border border-gray-200/90 shadow-xs flex items-center justify-center">
                    <PlanPosterIcon size={20} theme="light" />
                  </div>
                  {/* Orbiting mini avatars */}
                  <div className="absolute -top-3 w-6 h-6 rounded-full overflow-hidden border border-white shadow-xs">
                    <img
                      src="https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=60&auto=format&fit=crop&q=80"
                      alt="team"
                      loading="lazy"
                      decoding="async"
                      fetchPriority="low"
                      width={24}
                      height={24}
                      onError={(e) => {
                        const target = e.target as HTMLImageElement;
                        target.onerror = null;
                        target.src = '/images/default-avatar.png';
                      }}
                    />
                  </div>
                  <div className="absolute -bottom-3 w-6 h-6 rounded-full overflow-hidden border border-white shadow-xs">
                    <img
                      src="https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=60&auto=format&fit=crop&q=80"
                      alt="team"
                      loading="lazy"
                      decoding="async"
                      fetchPriority="low"
                      width={24}
                      height={24}
                      onError={(e) => {
                        const target = e.target as HTMLImageElement;
                        target.onerror = null;
                        target.src = '/images/default-avatar.png';
                      }}
                    />
                  </div>
                  <div className="absolute -left-3 w-6 h-6 rounded-full overflow-hidden border border-white shadow-xs">
                    <img
                      src="https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=60&auto=format&fit=crop&q=80"
                      alt="team"
                      loading="lazy"
                      decoding="async"
                      fetchPriority="low"
                      width={24}
                      height={24}
                      onError={(e) => {
                        const target = e.target as HTMLImageElement;
                        target.onerror = null;
                        target.src = '/images/default-avatar.png';
                      }}
                    />
                  </div>
                  <div className="absolute -right-3 w-6 h-6 rounded-full overflow-hidden border border-white shadow-xs">
                    <img
                      src="https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=60&auto=format&fit=crop&q=80"
                      alt="team"
                      loading="lazy"
                      decoding="async"
                      fetchPriority="low"
                      width={24}
                      height={24}
                      onError={(e) => {
                        const target = e.target as HTMLImageElement;
                        target.onerror = null;
                        target.src = '/images/default-avatar.png';
                      }}
                    />
                  </div>
                </div>
              </div>

              <h3 className="text-base font-bold text-gray-900">For teams &amp; agencies</h3>
              <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                Isolate client workspaces, collaborate on post drafts, and maintain brand approvals effortlessly.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ================= 5. CURVED ARC INTEGRATION CAROUSEL (Video Frame 00:07 - 00:10) ================= */}
      <section id="integrations" className="py-20 px-6 max-w-5xl mx-auto text-center">
        {/* Category Pill */}
        <div className="w-10 h-10 rounded-2xl bg-red-50 text-red-600 border border-red-100 flex items-center justify-center mx-auto mb-3 shadow-2xs">
          <Share2 className="w-5 h-5" />
        </div>

        <h2 className="text-3xl sm:text-5xl font-black text-gray-900 tracking-tight">
          Integrate with your existing<br />channels in seconds
        </h2>

        <p className="mt-2 text-xs sm:text-sm text-gray-500 max-w-md mx-auto">
          Direct platform APIs with official OAuth authorization. No third-party scrapers, zero security risks.
        </p>

        {/* Curved Arc Layout (Isolated state so 4.5s auto-rotation does not re-render landing page) */}
        <IntegrationShowcase />
      </section>

      {/* ================= 6. ENVELOPE TESTIMONIALS SLIDER (Video Frame 00:11 - 00:14) ================= */}
      <section className="py-20 px-6 max-w-4xl mx-auto text-center">
        <h2 className="text-3xl sm:text-5xl font-black text-gray-900 tracking-tight">
          Words of Appreciation
        </h2>
        <p className="mt-2 text-xs sm:text-sm text-gray-500 max-w-md mx-auto">
          Thousands of businesses, from startups to enterprises, use Plan Poster to schedule and scale social content.
        </p>

        {/* Envelope Container Visual (Isolated state) */}
        <TestimonialsShowcase />
      </section>

      {/* ================= 7. OFFICIAL PRICING SECTION ================= */}
      <section id="pricing" className="py-20 px-4 sm:px-6 md:px-8 lg:px-10 xl:px-12 2xl:px-16 w-full max-w-[1920px] mx-auto border-t border-gray-200/80">
        <div className="text-center mb-8">
          <span className="text-xs font-bold text-gray-500 uppercase tracking-wider block mb-2">
            Official Plan Poster Plans
          </span>
          <h2 className="text-3xl sm:text-5xl font-black text-gray-900 tracking-tight">
            Simple, transparent plans for creators &amp; teams
          </h2>
          <p className="text-xs sm:text-sm text-gray-500 mt-2 max-w-xl mx-auto">
            Start completely free with 3 channels, or unlock unlimited publishing across Instagram, Facebook, and YouTube with verified official Meta &amp; Google APIs.
          </p>
        </div>

        {/* Monthly / Yearly Billing Toggle (Strictly INR - Clean Pills) */}
        <div className="flex flex-col items-center justify-center space-y-3 mb-12">
          <div className="inline-flex items-center bg-gray-100 p-1.5 rounded-2xl border border-gray-200/90 shadow-2xs">
            <button
              type="button"
              onClick={() => handleToggleInterval('monthly')}
              className={`px-5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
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
              className={`px-5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                billingInterval === 'yearly'
                  ? 'bg-[#CAE6D1] text-[#182B1E] shadow-xs'
                  : 'text-gray-600 hover:text-gray-950'
              }`}
            >
              Yearly
            </button>
          </div>

          {/* Confirmation Toast when Yearly Selected (Positioned cleanly under toggle) */}
          {showYearlyToast && (
            <div className="bg-gray-900 text-white text-xs font-bold px-4 py-2 rounded-xl shadow-xl flex items-center space-x-2 animate-in fade-in slide-in-from-top-1 duration-200 whitespace-nowrap">
              <CheckCircle2 className="w-4 h-4 text-[#CAE6D1] shrink-0" />
              <span>Your yearly discount has been applied!</span>
              <button
                type="button"
                onClick={() => setShowYearlyToast(false)}
                className="text-gray-400 hover:text-white ml-1.5 cursor-pointer"
              >
                ✕
              </button>
            </div>
          )}
        </div>

        {/* 5-Plan Responsive Pricing Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4 lg:gap-5 xl:gap-6 items-stretch w-full">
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
            const priceFormatted =
              plan.id === 'free'
                ? '₹0'
                : isYearly
                ? `₹${plan.yearlyPriceInr.toLocaleString('en-IN')}`
                : `₹${plan.priceInr.toLocaleString('en-IN')}`;
            const periodLabel = isYearly ? '/year' : '/month';

            return (
              <div
                key={plan.id}
                className={`relative flex flex-col justify-between bg-white rounded-3xl transition-all duration-200 ${
                  isPro
                    ? 'border-2 border-[#7AAE8A] shadow-xl ring-4 ring-[#CAE6D1]/45 scale-[1.02] z-10'
                    : isGrowth
                    ? 'border-2 border-blue-500 shadow-xl ring-4 ring-blue-500/10 scale-[1.01] z-10'
                    : 'border border-gray-200/90 shadow-xs hover:shadow-md hover:border-gray-300'
                } p-5 sm:p-6 lg:p-6 xl:p-7`}
              >
                {/* Badges */}
                {isPro && (
                  <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 bg-[#CAE6D1] text-[#182B1E] text-[10px] font-black tracking-wider uppercase px-3.5 py-1 rounded-full shadow-md flex items-center space-x-1 whitespace-nowrap">
                    <Sparkles className="w-3 h-3" />
                    <span>MOST POPULAR</span>
                  </div>
                )}
                {isGrowth && (
                  <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 bg-blue-600 text-white text-[10px] font-black tracking-wider uppercase px-3.5 py-1 rounded-full shadow-md flex items-center space-x-1 whitespace-nowrap">
                    <Zap className="w-3 h-3 fill-white" />
                    <span>BEST VALUE</span>
                  </div>
                )}

                <div className="space-y-4">
                  {/* Plan Header */}
                  <div>
                    <h3 className="text-xl font-black text-gray-950">{plan.name}</h3>
                    <p className="text-xs text-gray-500 font-medium mt-0.5">{plan.tagline}</p>
                  </div>

                  {/* Price Display */}
                  <div className="pt-2 pb-2 border-b border-gray-100">
                    {/* Normal annual price strikethrough in yearly mode */}
                    {isYearly && plan.id !== 'free' && (
                      <div className="text-xs text-gray-400 font-medium line-through">
                        ₹{plan.normalAnnualPriceInr.toLocaleString('en-IN')}/year
                      </div>
                    )}

                    <div className="flex items-baseline space-x-1">
                      <span className="text-3xl sm:text-4xl font-black text-gray-950">
                        {priceFormatted}
                      </span>
                      <span className="text-xs font-semibold text-gray-500">{periodLabel}</span>
                    </div>

                    {/* Actual Yearly Savings Badge */}
                    {isYearly && plan.id !== 'free' && (
                      <div className="mt-1.5">
                        <span className="inline-flex items-center text-[10px] font-black px-2 py-0.5 rounded-full bg-[#CAE6D1]/65 text-[#1F3A28] border border-[#A4CEB0]">
                          Save ₹{plan.yearlySavingsInr.toLocaleString('en-IN')} yearly
                        </span>
                      </div>
                    )}

                    <p className="text-[11px] text-gray-400 font-medium mt-1">
                      {plan.id === 'free'
                        ? 'Free forever'
                        : isYearly
                        ? 'Billed yearly in INR'
                        : 'Billed monthly in INR'}
                    </p>
                  </div>

                  {/* Core Capacity Highlights */}
                  <div className="bg-gray-50/90 rounded-2xl p-3.5 border border-gray-150 space-y-2.5">
                    <div>
                      <div className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                        Connected Channels
                      </div>
                      <div className="text-sm font-black text-gray-950 mt-0.5">
                        {plan.channelsLimit} Channels
                      </div>
                    </div>

                    <div className="pt-2 border-t border-gray-200/70">
                      <div className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                        Monthly Posts
                      </div>
                      <div className="mt-0.5">
                        <div
                          className={`text-sm font-black ${
                            plan.id === 'free' ? 'text-gray-950' : 'text-[#1F3A28] font-extrabold'
                          }`}
                        >
                          {plan.id === 'free' ? '10 posts / month' : 'Unlimited posts'}
                        </div>
                        <div className="text-[11px] font-medium text-gray-500 mt-0.5">
                          {plan.id === 'free' ? 'Shared across all channels' : 'No scheduling caps'}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Features List */}
                  <div className="space-y-2.5 pt-2">
                    <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">Included Benefits</p>
                    <ul className="space-y-2">
                      {plan.features.map((feat, idx) => (
                        <li key={idx} className="flex items-start text-xs sm:text-[13px] text-gray-700 leading-normal">
                          <Check
                            className={`w-4 h-4 mr-2.5 shrink-0 mt-0.5 ${
                              isPro ? 'text-[#386646]' : isGrowth ? 'text-blue-600' : 'text-gray-700'
                            }`}
                          />
                          <span className="break-normal">{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* CTA Button */}
                <div className="pt-6">
                  {plan.id === 'free' ? (
                    <Link
                      href="/login?mode=signup"
                      className="w-full py-3 px-3.5 rounded-xl text-xs font-bold bg-gray-100 hover:bg-gray-200 text-gray-900 flex items-center justify-center space-x-2 transition-all cursor-pointer shadow-2xs whitespace-nowrap"
                    >
                      <span>Get Started Free</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  ) : (
                    <Link
                      href="/pricing"
                      className={`w-full py-3 px-3.5 rounded-xl text-xs font-bold flex items-center justify-center space-x-2 transition-all cursor-pointer shadow-md whitespace-nowrap ${
                        isPro
                          ? 'bg-[#CAE6D1] hover:bg-[#B5D9BF] text-[#182B1E] border border-[#9CC7A8] shadow-[#CAE6D1]/50'
                          : isGrowth
                          ? 'bg-blue-600 hover:bg-blue-700 text-white shadow-blue-600/20'
                          : 'bg-gray-900 hover:bg-black text-white'
                      }`}
                    >
                      <span>Upgrade to {plan.name}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Footnote / Trust Badges */}
        <div className="mt-12 text-center text-xs text-gray-500 space-y-2">
          <p className="flex items-center justify-center flex-wrap gap-x-6 gap-y-2 font-medium">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#386646]" />
              Verified official Meta &amp; Google APIs
            </span>
            <span>•</span>
            <span>All paid plans include unlimited posts</span>
            <span>•</span>
            <span>No hidden fees • Cancel anytime</span>
          </p>
          <div className="pt-2">
            <Link
              href="/pricing"
              className="text-[#1F3A28] hover:text-[#182B1E] font-bold underline inline-flex items-center gap-1 text-xs"
            >
              <span>View full plan comparison &amp; checkout options</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
        </div>
      </section>

      {/* ================= 8. FAQ ACCORDION ================= */}
      <section id="faq" className="py-20 px-6 max-w-3xl mx-auto border-t border-gray-200/80">
        <div className="text-center mb-12">
          <span className="text-xs font-bold text-gray-500 uppercase tracking-wider block mb-2">
            Common Questions
          </span>
          <h2 className="text-3xl font-black text-gray-900 tracking-tight">
            Frequently Asked Questions
          </h2>
        </div>

        <FaqAccordionSection />
      </section>

      {/* ================= 9. GIANT BRAND FOOTER ================= */}
      <footer className="px-4 sm:px-6 pb-8 sm:pb-12 pt-8 max-w-6xl mx-auto">
        <div className="rounded-3xl bg-white border border-gray-200/80 pt-8 px-6 pb-4 sm:pt-12 sm:px-10 sm:pb-6 shadow-sm relative overflow-hidden">
          {/* Top Row: Brand Info + Nav Columns + Follow Us */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8 pb-8 relative z-10">
            {/* Column 1: Brand Statement */}
            <div className="md:col-span-1 space-y-3">
              <PlanPosterLogo size="sm" />
              <p className="text-xs text-gray-500 leading-relaxed">
                Plan Poster is the all-in-one social scheduling platform that helps creators and teams build a thriving audience across YouTube, Instagram, Facebook, and LinkedIn.
              </p>
            </div>

            {/* Column 2: Product */}
            <div className="space-y-2 text-xs">
              <p className="font-bold text-gray-900">Product</p>
              <ul className="space-y-1.5 text-gray-500">
                <li><a href="#features" className="hover:text-black transition-colors">YouTube Studio</a></li>
                <li><a href="#features" className="hover:text-black transition-colors">Calendar Queue</a></li>
                <li><a href="#features" className="hover:text-black transition-colors">Frame Extractor</a></li>
                <li><a href="#features" className="hover:text-black transition-colors">Insights &amp; Analytics</a></li>
              </ul>
            </div>

            {/* Column 3: Trust & Legal */}
            <div className="space-y-2 text-xs">
              <p className="font-bold text-gray-900">Trust &amp; Legal</p>
              <ul className="space-y-1.5 text-gray-500">
                <li><Link href="/privacy" className="hover:text-black transition-colors">Privacy Policy</Link></li>
                <li><Link href="/terms" className="hover:text-black transition-colors">Terms of Service</Link></li>
                <li><Link href="/security" className="hover:text-black transition-colors">Security Architecture</Link></li>
                <li><Link href="/legal" className="hover:text-black transition-colors">Legal Center</Link></li>
                <li><Link href="/sitemap" className="hover:text-black transition-colors">Sitemap</Link></li>
              </ul>
            </div>

            {/* Column 4: Follow Us */}
            <div className="space-y-2 text-xs">
              <p className="font-bold text-gray-900">Follow us</p>
              <div className="flex items-center space-x-2 pt-1">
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
                ].map((social) => (
                  <a
                    key={social.platform}
                    href={social.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-8 h-8 rounded-xl bg-gray-50 hover:bg-gray-100 border border-gray-200 flex items-center justify-center transition-colors"
                    title={social.title}
                    aria-label={social.title}
                  >
                    <PlatformLogo platform={social.platform} className="w-4 h-4" />
                  </a>
                ))}
              </div>
            </div>
          </div>

          {/* Copyright & Legal Bar */}
          <div className="relative z-10 py-4 border-t border-gray-100 flex flex-col sm:flex-row items-center justify-between text-[11px] text-gray-400 gap-2">
            <span>&copy; 2026 Plan Poster Technologies Inc. All rights reserved.</span>
            <div className="flex items-center space-x-3 text-gray-500">
              <Link href="/privacy" className="hover:text-black transition-colors">Privacy</Link>
              <span>•</span>
              <Link href="/terms" className="hover:text-black transition-colors">Terms</Link>
              <span>•</span>
              <Link href="/security" className="hover:text-black transition-colors">Security</Link>
              <span>•</span>
              <Link href="/legal" className="hover:text-black transition-colors">Legal Hub</Link>
              <span>•</span>
              <Link href="/sitemap" className="hover:text-black transition-colors">Sitemap</Link>
            </div>
          </div>

          {/* Monumental Full-Width Theme Brand Wordmark Anchoring Footer */}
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
