'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Check,
  Sparkles,
  Zap,
  ShieldCheck,
  Lock,
  ChevronLeft,
  ChevronRight,
  Loader2,
  CheckCircle2,
  X,
  CreditCard,
  Layers,
  Calendar,
  RefreshCw,
  ArrowUpRight,
  RotateCcw,
} from 'lucide-react';
import {
  OFFICIAL_PLANS,
  PlanId,
  SubscriptionPlan,
  BillingInterval,
} from '@/lib/pricing-config';
import { SocialAccount } from '@/types/social';
import { getAuthHeaders } from '@/lib/supabase';
import { useRazorpayCheckout } from '@/lib/razorpayCheckout';

import { AuthUserLike } from '@/lib/organizationClient';

interface BillingSubscriptionRecord {
  userId?: string;
  planId?: PlanId;
  status?: string;
  channelsLimit?: number;
  currentPeriodEnd?: string;
}

interface BillingUsageRecord {
  channels?: {
    connected?: number;
    limit?: number;
  };
  monthlyPosts?: {
    totalUsed?: number;
  };
}

interface BillingTransactionRecord {
  id: string;
  createdAt: string;
  currency?: string;
  amount: number;
  provider?: string;
  providerPaymentId?: string;
  status?: string;
}

interface PlansAndBillingsViewProps {
  authUser?: AuthUserLike | null;
  accounts?: SocialAccount[];
  workspaceId?: string;
}

const ORDERED_PLAN_IDS: PlanId[] = ['free', 'starter', 'pro', 'growth', 'agency'];

const COMPARISON_ROWS: Array<{
  label: string;
  renderValue: (plan: SubscriptionPlan) => string;
}> = [
  {
    label: 'Connected Social Channels',
    renderValue: (p) => `${p.channelsLimit} channels`,
  },
  {
    label: 'Monthly Posts Allowance',
    renderValue: (p) => (p.monthlyPostsLimit === -1 ? 'Unlimited' : `${p.monthlyPostsLimit} / month`),
  },
  {
    label: 'Failed Posts Quota Rule',
    renderValue: () => 'Never deducted',
  },
  {
    label: 'Scheduled Queue & Calendar',
    renderValue: () => '10-sec precision',
  },
  {
    label: 'Analytics & Insights',
    renderValue: (p) => (p.analyticsTier === 'advanced' ? 'Advanced Insights' : 'Core Analytics'),
  },
  {
    label: 'Official OAuth 2.0 Security',
    renderValue: () => 'Meta & Google Verified',
  },
];

export const PlansAndBillingsView: React.FC<PlansAndBillingsViewProps> = ({
  authUser,
  accounts = [],
  workspaceId,
}) => {
  const authUserId = authUser?.id || '';
  const authUserEmail = authUser?.email || '';

  const [billingInterval, setBillingInterval] = useState<BillingInterval>('monthly');
  const [showYearlyToast, setShowYearlyToast] = useState(false);
  const [subscriptionData, setSubscriptionData] = useState<BillingSubscriptionRecord | null>(null);
  const [usageData, setUsageData] = useState<BillingUsageRecord | null>(null);
  const [transactions, setTransactions] = useState<BillingTransactionRecord[]>([]);
  const [isLoadingBilling, setIsLoadingBilling] = useState(Boolean(authUserId));
  const [isCancelling, setIsCancelling] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // Scroll & float showcase states
  const deckRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const comparisonRef = useRef<HTMLDivElement>(null);
  const [activeFocusedPlan, setActiveFocusedPlan] = useState<PlanId>('pro');
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(true);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [isComparisonVisible, setIsComparisonVisible] = useState(false);

  const {
    loadingPlanId,
    checkoutError,
    setCheckoutError,
    startCheckout,
    resetCheckout,
  } = useRazorpayCheckout();

  const fetchBillingSummary = useCallback(async () => {
    if (!authUserId) {
      setIsLoadingBilling(false);
      return;
    }

    setIsLoadingBilling(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/billing/subscription?userId=${encodeURIComponent(authUserId)}&email=${encodeURIComponent(
          authUserEmail
        )}&workspaceId=${encodeURIComponent(workspaceId || '')}`,
        { headers }
      );
      if (res.ok) {
        const data = await res.json();
        if (data?.success) {
          setSubscriptionData(data.subscription || null);
          setUsageData(data.usage || null);
          setTransactions(Array.isArray(data.transactions) ? data.transactions : []);
        }
      }
    } catch (err) {
      console.warn('[PlansAndBillings] Notice loading billing:', err);
    } finally {
      setIsLoadingBilling(false);
    }
  }, [authUserId, authUserEmail, workspaceId]);

  useEffect(() => {
    if (!authUserId) return;
    let active = true;

    getAuthHeaders()
      .then((headers) =>
        fetch(
          `/api/billing/subscription?userId=${encodeURIComponent(authUserId)}&email=${encodeURIComponent(
            authUserEmail
          )}&workspaceId=${encodeURIComponent(workspaceId || '')}`,
          { headers }
        )
      )
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data?.success) return;
        setSubscriptionData(data.subscription || null);
        setUsageData(data.usage || null);
        setTransactions(Array.isArray(data.transactions) ? data.transactions : []);
      })
      .catch((err) => console.warn('[PlansAndBillings] Notice loading billing:', err))
      .finally(() => {
        if (active) setIsLoadingBilling(false);
      });

    return () => {
      active = false;
    };
  }, [authUserId, authUserEmail, workspaceId]);

  // Reveal comparison matrix smoothly on scroll
  useEffect(() => {
    const el = comparisonRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setIsComparisonVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setIsComparisonVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.12 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const updateScrollIndicators = useCallback(() => {
    const el = deckRef.current;
    if (!el) return;

    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const current = el.scrollLeft;

    setCanScrollLeft(current > 12);
    setCanScrollRight(maxScroll - current > 12);
    setScrollProgress(maxScroll > 0 ? Math.min(1, Math.max(0, current / maxScroll)) : 0);

    // Find closest card to deck center for active pill indicator
    const deckCenter = current + el.clientWidth / 2;
    let closestId: PlanId = activeFocusedPlan;
    let closestDist = Infinity;

    for (const planId of ORDERED_PLAN_IDS) {
      const cardEl = cardRefs.current[planId];
      if (!cardEl) continue;
      const cardCenter = cardEl.offsetLeft + cardEl.offsetWidth / 2;
      const dist = Math.abs(deckCenter - cardCenter);
      if (dist < closestDist) {
        closestDist = dist;
        closestId = planId;
      }
    }
    setActiveFocusedPlan(closestId);
  }, [activeFocusedPlan]);

  useEffect(() => {
    updateScrollIndicators();
    const handleResize = () => updateScrollIndicators();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [updateScrollIndicators]);

  const scrollDeckBy = (direction: 'left' | 'right') => {
    const el = deckRef.current;
    if (!el) return;
    const step = Math.max(290, Math.round(el.clientWidth * 0.55));
    el.scrollBy({
      left: direction === 'left' ? -step : step,
      behavior: 'smooth',
    });
  };

  const scrollToPlan = (planId: PlanId) => {
    setActiveFocusedPlan(planId);
    const cardEl = cardRefs.current[planId];
    const deckEl = deckRef.current;
    if (!cardEl || !deckEl) return;

    const targetLeft = cardEl.offsetLeft - (deckEl.clientWidth - cardEl.offsetWidth) / 2;
    deckEl.scrollTo({
      left: Math.max(0, targetLeft),
      behavior: 'smooth',
    });
  };

  const handleToggleInterval = (interval: BillingInterval) => {
    if (interval === billingInterval) return;
    resetCheckout(true);
    setBillingInterval(interval);
    if (interval === 'yearly') {
      setShowYearlyToast(true);
      setTimeout(() => setShowYearlyToast(false), 4500);
    } else {
      setShowYearlyToast(false);
    }
  };

  const handleUpgradePlan = async (plan: SubscriptionPlan) => {
    if (plan.id === 'free') return;
    setStatusBanner(null);

    await startCheckout({
      planId: plan.id,
      billingInterval,
      onSuccess: (upgradedId) => {
        setStatusBanner(`Successfully upgraded to ${OFFICIAL_PLANS[upgradedId].name} plan!`);
        fetchBillingSummary();
      },
    });
  };

  const handleCancelSubscription = async () => {
    if (
      !confirm(
        'Cancel your paid subscription? Existing connected channels and posts stay preserved, and your quota will return to the Free plan (3 channels, 10 monthly posts).'
      )
    ) {
      return;
    }

    setIsCancelling(true);
    try {
      const res = await fetch('/api/billing/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: authUserId || subscriptionData?.userId,
          email: authUserEmail,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        setStatusBanner(data.message || 'Subscription cancelled.');
        fetchBillingSummary();
      } else {
        setCheckoutError(data?.error || 'Unable to cancel subscription right now.');
      }
    } catch (err: unknown) {
      setCheckoutError(err instanceof Error ? err.message : 'Error cancelling subscription.');
    } finally {
      setIsCancelling(false);
    }
  };

  const activePlanId: PlanId = (subscriptionData?.planId || 'free') as PlanId;
  const activePlanConfig = OFFICIAL_PLANS[activePlanId] || OFFICIAL_PLANS.free;
  const isPaidActive =
    activePlanId !== 'free' && subscriptionData?.status === 'active';
  const connectedChannelsCount =
    usageData?.channels?.connected ?? accounts.filter((a) => a.status === 'connected' || !a.status).length;
  const channelLimit =
    usageData?.channels?.limit || subscriptionData?.channelsLimit || activePlanConfig.channelsLimit;
  const monthlyPostsUsed = usageData?.monthlyPosts?.totalUsed ?? 0;
  const isYearly = billingInterval === 'yearly';

  return (
    <div className="min-h-full relative overflow-x-clip bg-gradient-to-b from-[#F4F8F5] via-[#FAFDFB] to-[#F9FAFB] pb-20">
      {/* Subtle Ambient Floating Backdrop Orbs in Signature Mint Theme */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/4 w-[420px] h-[420px] rounded-full bg-[#CAE6D1]/35 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-40 right-1/5 w-[340px] h-[340px] rounded-full bg-[#A4CEB0]/25 blur-3xl"
      />

      <div className="relative z-10 max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-10 pt-8 sm:pt-10 space-y-8">
        {/* Top Hero + Current Plan Glass Capsule */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-2.5 max-w-2xl">
            <div className="inline-flex items-center space-x-2 px-3.5 py-1 rounded-full bg-white/90 border border-[#A4CEB0]/80 shadow-2xs text-[11px] font-bold text-[#1F3A28] uppercase tracking-wider backdrop-blur-md">
              <Sparkles className="w-3.5 h-3.5 text-[#386646]" />
              <span>Plans &amp; Billings</span>
            </div>
            <h1 className="text-2xl sm:text-4xl font-black text-gray-950 tracking-tight leading-tight">
              Scale your publishing{' '}
              <span className="text-[#386646]">without friction.</span>
            </h1>
            <p className="text-xs sm:text-sm text-gray-600 font-medium leading-relaxed">
              Glide smoothly through our plans below. Upgrade instantly with secure Razorpay checkout or review your current monthly post &amp; channel allowances.
            </p>
          </div>

          {/* Floating Current Plan Status Pill */}
          <div className="bg-white/90 backdrop-blur-xl border border-white ring-1 ring-[#386646]/10 rounded-3xl p-4 sm:p-5 shadow-[0_14px_34px_-12px_rgba(24,43,30,0.12)] flex flex-wrap items-center gap-4 sm:gap-6 shrink-0">
            <div className="space-y-0.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block">
                Current Plan
              </span>
              <div className="flex items-center space-x-2">
                <span className="text-sm font-black text-gray-950">
                  {activePlanConfig.name}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#CAE6D1]/70 text-[#182B1E] border border-[#9CC7A8]">
                  {isPaidActive ? 'Active' : 'Free Tier'}
                </span>
              </div>
            </div>

            <div className="h-8 w-px bg-gray-200 hidden sm:block" />

            <div className="space-y-0.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block">
                Channels
              </span>
              <div className="text-sm font-black text-gray-900">
                {isLoadingBilling ? '—' : `${connectedChannelsCount} / ${channelLimit}`}
              </div>
            </div>

            <div className="h-8 w-px bg-gray-200 hidden sm:block" />

            <div className="space-y-0.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block">
                Monthly Posts
              </span>
              <div className="text-sm font-black text-[#1F3A28]">
                {isPaidActive ? 'Unlimited' : `${monthlyPostsUsed} / 10`}
              </div>
            </div>

            {isPaidActive && (
              <button
                type="button"
                onClick={handleCancelSubscription}
                disabled={isCancelling}
                className="ml-auto px-3 py-1.5 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50"
              >
                {isCancelling ? 'Cancelling...' : 'Cancel Plan'}
              </button>
            )}
          </div>
        </div>

        {/* Status / Checkout Alert Banners */}
        {statusBanner && (
          <div className="bg-[#CAE6D1]/45 border border-[#9CC7A8] text-[#182B1E] px-4 py-3 rounded-2xl text-xs font-semibold flex items-center justify-between shadow-xs animate-in fade-in duration-200">
            <div className="flex items-center space-x-2">
              <CheckCircle2 className="w-4 h-4 text-[#386646] shrink-0" />
              <span>{statusBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setStatusBanner(null)}
              className="p-1 rounded-lg hover:bg-white/60 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {checkoutError && (
          <div className="bg-amber-50 border border-amber-200 text-amber-900 px-4 py-3 rounded-2xl text-xs font-semibold flex items-center justify-between shadow-xs animate-in fade-in duration-200">
            <span>{checkoutError}</span>
            <button
              type="button"
              onClick={() => setCheckoutError(null)}
              className="text-amber-700 hover:text-amber-950 font-bold ml-3 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Controls Bar: Monthly/Yearly Switcher + Quick-Scroll Plan Pills + Deck Arrows */}
        <div className="flex flex-col md:flex-row items-center justify-between gap-4 bg-white/80 backdrop-blur-md border border-white ring-1 ring-gray-200/70 rounded-3xl px-4 py-3 shadow-[0_8px_24px_-8px_rgba(15,23,42,0.06)]">
          {/* Monthly / Yearly Toggle */}
          <div className="flex items-center gap-3 flex-wrap justify-center">
            <div className="inline-flex items-center bg-gray-100/90 p-1 rounded-2xl border border-gray-200/80">
              <button
                type="button"
                onClick={() => handleToggleInterval('monthly')}
                className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  !isYearly
                    ? 'bg-white text-gray-950 shadow-xs'
                    : 'text-gray-600 hover:text-gray-950'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => handleToggleInterval('yearly')}
                className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center space-x-1.5 ${
                  isYearly
                    ? 'bg-[#CAE6D1] text-[#182B1E] shadow-xs border border-[#9CC7A8]/60'
                    : 'text-gray-600 hover:text-gray-950'
                }`}
              >
                <span>Yearly</span>
                <span className="text-[10px] font-black px-1.5 py-0.5 rounded-full bg-white/80 text-[#386646]">
                  Save up to 17%
                </span>
              </button>
            </div>

            {showYearlyToast && (
              <span className="inline-flex items-center space-x-1.5 bg-gray-900 text-white text-[11px] font-bold px-3 py-1.5 rounded-xl shadow-md animate-in fade-in duration-200">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#CAE6D1]" />
                <span>Yearly discount applied!</span>
              </span>
            )}
          </div>

          {/* Quick-Jump Scroll Selector + Left/Right Deck Arrows */}
          <div className="flex items-center gap-2 flex-wrap justify-center">
            <div className="hidden sm:flex items-center gap-1 bg-gray-50 border border-gray-200/80 rounded-full p-1">
              {ORDERED_PLAN_IDS.map((pid) => {
                const p = OFFICIAL_PLANS[pid];
                const isFocused = activeFocusedPlan === pid;
                return (
                  <button
                    key={pid}
                    type="button"
                    onClick={() => scrollToPlan(pid)}
                    className={`px-3 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
                      isFocused
                        ? 'bg-[#CAE6D1] text-[#182B1E] shadow-2xs'
                        : 'text-gray-500 hover:text-gray-900 hover:bg-white'
                    }`}
                  >
                    {p.name}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center space-x-1.5">
              <button
                type="button"
                onClick={() => scrollDeckBy('left')}
                disabled={!canScrollLeft}
                aria-label="Scroll plans left"
                className="w-8 h-8 rounded-full bg-white border border-gray-200 hover:border-[#7AAE8A] text-gray-700 hover:text-[#1F3A28] disabled:opacity-35 flex items-center justify-center shadow-2xs transition-all cursor-pointer disabled:cursor-default"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => scrollDeckBy('right')}
                disabled={!canScrollRight}
                aria-label="Scroll plans right"
                className="w-8 h-8 rounded-full bg-white border border-gray-200 hover:border-[#7AAE8A] text-gray-700 hover:text-[#1F3A28] disabled:opacity-35 flex items-center justify-center shadow-2xs transition-all cursor-pointer disabled:cursor-default"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* FLOATING-IN-THE-AIR SCROLLABLE PLAN DECK */}
        <div className="relative -mx-2 sm:-mx-4">
          {/* Subtle Edge Fade Hints on Horizontal Scroll */}
          {canScrollLeft && (
            <div
              aria-hidden="true"
              className="hidden md:block pointer-events-none absolute left-0 top-0 bottom-8 w-10 bg-gradient-to-r from-[#F6FAF7] to-transparent z-20"
            />
          )}
          {canScrollRight && (
            <div
              aria-hidden="true"
              className="hidden md:block pointer-events-none absolute right-0 top-0 bottom-8 w-10 bg-gradient-to-l from-[#F6FAF7] to-transparent z-20"
            />
          )}

          <div
            ref={deckRef}
            onScroll={updateScrollIndicators}
            className="flex items-stretch gap-5 lg:gap-6 overflow-x-auto snap-x snap-mandatory scroll-smooth px-4 sm:px-6 pt-7 pb-10 no-scrollbar"
          >
            {ORDERED_PLAN_IDS.map((planId, idx) => {
              const plan = OFFICIAL_PLANS[planId];
              const isCurrent = activePlanId === plan.id;
              const isPro = Boolean(plan.isPopular);
              const isGrowth = Boolean(plan.isBestValue);
              const isLoading = loadingPlanId === plan.id;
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
                  ref={(node) => {
                    cardRefs.current[plan.id] = node;
                  }}
                  className="plan-floating-wrapper snap-center shrink-0 w-[286px] sm:w-[305px] xl:w-[calc((100%-96px)/5)] min-w-[276px] flex flex-col justify-between group"
                >
                  {/* Floating Card Body */}
                  <div
                    style={{ animationDelay: `${idx * 0.45}s` }}
                    className={`plan-floating-card relative flex-1 flex flex-col justify-between rounded-[28px] p-6 transition-all duration-300 backdrop-blur-xl ${
                      isPro
                        ? 'bg-gradient-to-b from-white via-[#F6FBF7] to-white border-2 border-[#7AAE8A] ring-4 ring-[#CAE6D1]/50 shadow-[0_26px_55px_-14px_rgba(56,102,70,0.26),0_10px_24px_-8px_rgba(15,23,42,0.08)] group-hover:-translate-y-2.5 group-hover:shadow-[0_34px_70px_-14px_rgba(56,102,70,0.34)]'
                        : isGrowth
                        ? 'bg-gradient-to-b from-white via-[#F7FAFF] to-white border-2 border-blue-500 ring-4 ring-blue-500/10 shadow-[0_26px_55px_-14px_rgba(37,99,235,0.20),0_10px_24px_-8px_rgba(15,23,42,0.08)] group-hover:-translate-y-2.5 group-hover:shadow-[0_34px_70px_-14px_rgba(37,99,235,0.28)]'
                        : 'bg-white/95 border border-white ring-1 ring-gray-200/90 shadow-[0_24px_48px_-14px_rgba(15,23,42,0.12),0_8px_20px_-6px_rgba(15,23,42,0.05)] group-hover:-translate-y-2 group-hover:ring-[#9CC7A8] group-hover:shadow-[0_32px_64px_-14px_rgba(24,43,30,0.18)]'
                    }`}
                  >
                    {/* Top Floating Pill Badges */}
                    {isPro && (
                      <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 bg-[#CAE6D1] text-[#182B1E] border border-[#9CC7A8] text-[10px] font-black tracking-wider uppercase px-3.5 py-1 rounded-full shadow-md flex items-center space-x-1 whitespace-nowrap">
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
                    {isCurrent && !isPro && !isGrowth && (
                      <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 bg-gray-900 text-white text-[10px] font-black tracking-wider uppercase px-3.5 py-1 rounded-full shadow-md whitespace-nowrap">
                        ACTIVE PLAN
                      </div>
                    )}

                    <div className="space-y-4">
                      {/* Title & Tagline */}
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-xl font-black text-gray-950">{plan.name}</h3>
                          <p className="text-xs text-gray-500 font-medium mt-0.5">{plan.tagline}</p>
                        </div>
                        {isCurrent && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#CAE6D1]/70 text-[#182B1E] border border-[#9CC7A8]/70 shrink-0">
                            Current
                          </span>
                        )}
                      </div>

                      {/* Price */}
                      <div className="pt-2 pb-3 border-b border-gray-100">
                        {isYearly && plan.id !== 'free' && (
                          <div className="text-xs text-gray-400 font-medium line-through">
                            ₹{plan.normalAnnualPriceInr.toLocaleString('en-IN')}/year
                          </div>
                        )}
                        <div className="flex items-baseline space-x-1">
                          <span className="text-3xl font-black text-gray-950">{priceFormatted}</span>
                          <span className="text-xs font-semibold text-gray-500">{periodLabel}</span>
                        </div>
                        {isYearly && plan.id !== 'free' && (
                          <div className="mt-1.5">
                            <span className="inline-flex items-center text-[10px] font-black px-2 py-0.5 rounded-full bg-[#CAE6D1]/70 text-[#1F3A28] border border-[#A4CEB0]">
                              Save ₹{plan.yearlySavingsInr.toLocaleString('en-IN')} yearly
                            </span>
                          </div>
                        )}
                        <p className="text-[11px] text-gray-400 font-medium mt-1">
                          {plan.id === 'free'
                            ? 'Free forever • 10 posts / mo'
                            : isYearly
                            ? 'Billed yearly in INR'
                            : 'Billed monthly in INR'}
                        </p>
                      </div>

                      {/* Capacity Highlight Box */}
                      <div className="bg-gray-50/90 rounded-2xl p-3.5 border border-gray-100 space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-gray-500 font-semibold">Channels</span>
                          <span className="font-black text-gray-950">{plan.channelsLimit} Connected</span>
                        </div>
                        <div className="flex items-center justify-between text-xs pt-1.5 border-t border-gray-200/70">
                          <span className="text-gray-500 font-semibold">Monthly Posts</span>
                          <span className="font-black text-[#1F3A28]">
                            {plan.id === 'free' ? '10 posts/mo' : 'Unlimited'}
                          </span>
                        </div>
                      </div>

                      {/* Features Checklist */}
                      <ul className="space-y-2 pt-1">
                        {plan.features.map((feat, fIdx) => (
                          <li key={fIdx} className="flex items-start text-xs text-gray-700 leading-snug">
                            <Check
                              className={`w-3.5 h-3.5 mr-2 shrink-0 mt-0.5 ${
                                isPro ? 'text-[#386646]' : isGrowth ? 'text-blue-600' : 'text-gray-700'
                              }`}
                            />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {/* Action CTA */}
                    <div className="pt-6 mt-5 border-t border-gray-100 flex items-center space-x-2">
                      <button
                        type="button"
                        disabled={isCurrent || plan.id === 'free' || isLoading}
                        onClick={() => handleUpgradePlan(plan)}
                        className={`flex-1 py-3 px-4 rounded-xl text-xs font-bold flex items-center justify-center space-x-1.5 transition-all whitespace-nowrap ${
                          isCurrent
                            ? 'bg-gray-100 text-gray-500 border border-gray-200 cursor-default'
                            : plan.id === 'free'
                            ? 'bg-gray-50 text-gray-500 border border-gray-200 cursor-default'
                            : isPro
                            ? 'bg-[#CAE6D1] hover:bg-[#B5D9BF] text-[#182B1E] border border-[#9CC7A8] shadow-md shadow-[#CAE6D1]/50 cursor-pointer'
                            : isGrowth
                            ? 'bg-blue-600 hover:bg-blue-700 text-white shadow-md shadow-blue-600/20 cursor-pointer'
                            : 'bg-gray-900 hover:bg-black text-white shadow-sm cursor-pointer'
                        } disabled:opacity-65`}
                      >
                        {isLoading ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Processing...</span>
                          </>
                        ) : isCurrent ? (
                          <span>Current Plan</span>
                        ) : plan.id === 'free' ? (
                          <span>Starter Default</span>
                        ) : (
                          <>
                            <Zap className="w-3.5 h-3.5 fill-current" />
                            <span>Upgrade to {plan.name}</span>
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </>
                        )}
                      </button>

                      {isLoading && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            resetCheckout(true);
                          }}
                          className="py-2.5 px-3 rounded-xl border border-gray-300 bg-white hover:bg-gray-100 text-xs font-semibold text-gray-700 cursor-pointer shadow-2xs shrink-0 flex items-center space-x-1"
                          title="Cancel checkout and reset"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Reset</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Soft Ambient Floor Reflection Oval (Gives true Floating-in-the-Air Depth) */}
                  <div
                    aria-hidden="true"
                    className={`plan-floor-shadow mx-auto mt-4 h-3.5 w-3/4 rounded-full blur-md transition-all duration-300 ${
                      isPro
                        ? 'bg-[#386646]/25'
                        : isGrowth
                        ? 'bg-blue-600/20'
                        : 'bg-slate-900/12'
                    }`}
                  />
                </div>
              );
            })}
          </div>

          {/* Interactive Scroll Progress Bar & Plan Dots */}
          <div className="flex items-center justify-center gap-4 px-4 mt-1">
            <div className="w-32 h-1.5 rounded-full bg-gray-200/80 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#386646] transition-all duration-150"
                style={{
                  width: '36%',
                  transform: `translateX(${scrollProgress * 175}%)`,
                }}
              />
            </div>
            <div className="flex items-center space-x-1.5">
              {ORDERED_PLAN_IDS.map((pid) => (
                <button
                  key={pid}
                  type="button"
                  onClick={() => scrollToPlan(pid)}
                  aria-label={`Scroll to ${OFFICIAL_PLANS[pid].name} plan`}
                  className={`h-2 rounded-full transition-all cursor-pointer ${
                    activeFocusedPlan === pid
                      ? 'w-5 bg-[#386646]'
                      : 'w-2 bg-gray-300 hover:bg-gray-400'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Scroll-Reveal Plan Comparison Matrix & Billing History */}
        <div
          ref={comparisonRef}
          className={`space-y-8 pt-4 transition-all duration-700 ${
            isComparisonVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6'
          }`}
        >
          {/* Side-by-Side Comparison Matrix */}
          <div className="bg-white/95 backdrop-blur-md rounded-3xl border border-gray-200/90 shadow-[0_14px_38px_-14px_rgba(15,23,42,0.08)] overflow-hidden">
            <div className="px-6 py-5 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-gray-50/60">
              <div className="flex items-center space-x-2.5">
                <div className="w-8 h-8 rounded-xl bg-[#CAE6D1]/70 text-[#182B1E] flex items-center justify-center">
                  <Layers className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-black text-gray-950">Compare All Plan Allowances</h2>
                  <p className="text-[11px] text-gray-500">
                    Failed posts never count toward your quota on any tier.
                  </p>
                </div>
              </div>
              <div className="flex items-center space-x-1.5 text-[11px] font-semibold text-[#386646]">
                <ShieldCheck className="w-4 h-4" />
                <span>256-bit Encrypted Razorpay Billing</span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left min-w-[680px]">
                <thead>
                  <tr className="border-b border-gray-100 text-gray-500">
                    <th className="py-3.5 px-6 font-bold">Capability</th>
                    {ORDERED_PLAN_IDS.map((pid) => (
                      <th
                        key={pid}
                        className={`py-3.5 px-4 font-black text-center ${
                          pid === 'pro'
                            ? 'text-[#1F3A28] bg-[#CAE6D1]/25'
                            : 'text-gray-900'
                        }`}
                      >
                        {OFFICIAL_PLANS[pid].name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {COMPARISON_ROWS.map((row) => (
                    <tr key={row.label} className="hover:bg-gray-50/70 transition-colors">
                      <td className="py-3.5 px-6 font-semibold text-gray-800">{row.label}</td>
                      {ORDERED_PLAN_IDS.map((pid) => (
                        <td
                          key={pid}
                          className={`py-3.5 px-4 text-center font-medium text-gray-700 ${
                            pid === 'pro' ? 'bg-[#CAE6D1]/15 font-bold text-[#182B1E]' : ''
                          }`}
                        >
                          {row.renderValue(OFFICIAL_PLANS[pid])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Payment & Billing History Card */}
          <div className="bg-white/95 backdrop-blur-md rounded-3xl border border-gray-200/90 shadow-[0_14px_38px_-14px_rgba(15,23,42,0.08)] p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center space-x-2.5">
                <div className="w-8 h-8 rounded-xl bg-gray-100 text-gray-800 flex items-center justify-center">
                  <CreditCard className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-gray-950">Billing &amp; Razorpay Receipts</h3>
                  <p className="text-[11px] text-gray-500">
                    Your verified subscription invoices and Razorpay transaction records.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={fetchBillingSummary}
                className="p-2 rounded-xl hover:bg-gray-100 text-gray-500 transition-colors cursor-pointer"
                title="Refresh billing records"
              >
                <RefreshCw className={`w-4 h-4 ${isLoadingBilling ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {transactions.length === 0 ? (
              <div className="p-6 rounded-2xl bg-gray-50/80 border border-gray-200/70 text-center space-y-1">
                <div className="text-xs font-bold text-gray-700 flex items-center justify-center space-x-1.5">
                  <Lock className="w-3.5 h-3.5 text-[#386646]" />
                  <span>
                    {isPaidActive
                      ? 'Your subscription is active. Official receipts will appear here cleanly.'
                      : 'No billing charges yet — you are on the Free plan (10 posts/month, 3 channels).'}
                  </span>
                </div>
                {subscriptionData?.currentPeriodEnd && (
                  <p className="text-[11px] text-gray-500 flex items-center justify-center space-x-1">
                    <Calendar className="w-3 h-3" />
                    <span>Next cycle: {new Date(subscriptionData.currentPeriodEnd).toLocaleDateString()}</span>
                  </p>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-gray-100 text-gray-400 font-bold uppercase text-[10px]">
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Amount</th>
                      <th className="py-2.5 px-3">Gateway</th>
                      <th className="py-2.5 px-3">Payment ID</th>
                      <th className="py-2.5 px-3 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 text-gray-800">
                    {transactions.map((t) => (
                      <tr key={t.id} className="hover:bg-gray-50">
                        <td className="py-3 px-3">{new Date(t.createdAt).toLocaleDateString()}</td>
                        <td className="py-3 px-3 font-bold">
                          {t.currency === 'USD' ? '$' : '₹'}
                          {t.amount}
                        </td>
                        <td className="py-3 px-3 capitalize">{t.provider || 'razorpay'}</td>
                        <td className="py-3 px-3 font-mono text-[11px] text-gray-500">
                          {t.providerPaymentId}
                        </td>
                        <td className="py-3 px-3 text-right">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#CAE6D1] text-[#182B1E]">
                            {String(t.status || 'succeeded').toUpperCase()}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
