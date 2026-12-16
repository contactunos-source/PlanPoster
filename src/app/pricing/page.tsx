'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Check,
  ArrowLeft,
  Loader2,
  Lock,
  ShieldCheck,
  Zap,
  Sparkles,
  Users,
  CheckCircle2,
  X,
} from 'lucide-react';
import { PlanPosterLogo } from '@/components/PlanPosterLogo';
import {
  OFFICIAL_PLANS,
  PlanId,
  SubscriptionPlan,
  BillingInterval,
  BillingCurrency,
  getPlanDisplayPrice,
} from '@/lib/pricing-config';
import { useRazorpayCheckout } from '@/lib/razorpayCheckout';

export default function PricingPage() {
  const router = useRouter();
  const [billingInterval, setBillingInterval] = useState<BillingInterval>('monthly');
  const [billingCurrency, setBillingCurrency] = useState<BillingCurrency>('USD');
  const [showYearlyToast, setShowYearlyToast] = useState(false);
  const [authUser, setAuthUser] = useState<{ id?: string; email?: string } | null>(null);
  const [currentPlan, setCurrentPlan] = useState<PlanId>('free');

  const {
    loadingPlanId,
    checkoutError,
    setCheckoutError,
    startCheckout,
    resetCheckout,
  } = useRazorpayCheckout();

  // Load current session & subscription status lazily only if user appears signed in
  useEffect(() => {
    if (typeof document === 'undefined' || !document.cookie.includes('pb_auth_session=1')) {
      return;
    }
    import('@/lib/supabase')
      .then(({ supabase }) => {
        if (!supabase) return;
        supabase.auth.getSession().then(({ data: { session } }) => {
          if (session?.user) {
            setAuthUser(session.user);
            fetch(`/api/billing/subscription?userId=${session.user.id}&email=${session.user.email || ''}`, {
              headers: session.access_token ? { Authorization: `Bearer ${session.access_token}` } : undefined,
            })
              .then((r) => r.json())
              .then((data) => {
                if (data?.subscription?.planId) {
                  setCurrentPlan(data.subscription.planId as PlanId);
                }
              })
              .catch(() => {});
          }
        });
      })
      .catch(() => {});
  }, []);

  // Handle switching to yearly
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

  // Handle switching currency
  const handleToggleCurrency = (currency: BillingCurrency) => {
    if (currency === billingCurrency) return;
    resetCheckout(true);
    setBillingCurrency(currency);
  };

  // Launch Checkout for the selected plan
  const handleSelectPlan = async (plan: SubscriptionPlan) => {
    if (plan.id === 'free') {
      resetCheckout(true);
      router.push(authUser ? '/dashboard' : '/login');
      return;
    }

    await startCheckout({
      planId: plan.id,
      billingInterval,
      onSuccess: (upgradedPlanId) => {
        try {
          Object.keys(sessionStorage).forEach((k) => {
            if (k.startsWith('pb_profile_menu_v1_')) sessionStorage.removeItem(k);
          });
        } catch {}
        router.push(`/dashboard?payment=success&plan=${upgradedPlanId}`);
      },
    });
  };

  const plansList = [
    OFFICIAL_PLANS.free,
    OFFICIAL_PLANS.starter,
    OFFICIAL_PLANS.pro,
    OFFICIAL_PLANS.growth,
    OFFICIAL_PLANS.agency,
  ];

  const isYearly = billingInterval === 'yearly';

  return (
    <div className="min-h-screen bg-[#fafbfc] text-gray-900 font-sans antialiased selection:bg-[#CAE6D1] selection:text-[#182B1E]">
      {/* Navigation Header */}
      <header className="sticky top-0 z-40 bg-white/95 md:bg-white/90 md:backdrop-blur-md border-b border-gray-200/80">
        <div className="w-full max-w-[1920px] mx-auto px-4 sm:px-6 md:px-8 lg:px-10 xl:px-12 2xl:px-16 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <Link
              href={authUser ? '/dashboard' : '/'}
              onClick={() => resetCheckout(true)}
              className="inline-flex items-center text-xs font-semibold text-gray-500 hover:text-gray-900 transition-colors p-2 rounded-lg hover:bg-gray-100 mr-2 cursor-pointer"
              title={authUser ? 'Return to Dashboard' : 'Return to Home'}
            >
              <ArrowLeft className="w-4 h-4 mr-1" />
              <span>Back</span>
            </Link>
            <PlanPosterLogo />
          </div>

          <div className="flex items-center space-x-3">
            <Link
              href={authUser ? '/dashboard' : '/login'}
              className="text-xs font-semibold text-gray-700 hover:text-gray-900 px-3 py-1.5 rounded-lg hover:bg-gray-100 transition-colors cursor-pointer"
            >
              {authUser ? 'Go to Dashboard' : 'Sign in'}
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="w-full max-w-[1920px] mx-auto px-4 sm:px-6 md:px-8 lg:px-10 xl:px-12 2xl:px-16 pt-10 pb-20 space-y-10">
        {/* Title & Benefit-focused Headline */}
        <div className="text-center max-w-3xl mx-auto space-y-3">
          <div className="inline-flex items-center space-x-1.5 bg-[#CAE6D1]/65 border border-[#A4CEB0] text-[#182B1E] text-[11px] font-bold px-3.5 py-1 rounded-full uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5 text-[#386646]" />
            <span>Official Plan Poster Plans</span>
          </div>

          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black text-gray-950 tracking-tight">
            Choose the right plan. <br className="hidden sm:inline" />
            <span className="text-[#386646]">Grow without limits.</span>
          </h1>

          <p className="text-sm sm:text-base text-gray-600 max-w-2xl mx-auto font-medium">
            Designed for creators, freelancers, businesses, and marketing agencies.
            Schedule and publish across Instagram, Facebook, LinkedIn, and Threads from one focused studio.
          </p>
        </div>

        {/* Global Error Banner */}
        {checkoutError && (
          <div className="max-w-2xl mx-auto bg-rose-50 border border-rose-200 text-rose-800 p-4 rounded-2xl text-xs flex items-center justify-between shadow-xs">
            <span>{checkoutError}</span>
            <button
              onClick={() => setCheckoutError(null)}
              className="text-rose-600 hover:text-rose-900 font-bold ml-3 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Interactive Controls Bar: Monthly / Yearly & INR / USD Toggles */}
        <div className="flex flex-col items-center justify-center space-y-3">
          <div className="flex flex-wrap items-center justify-center gap-3">
            <div className="inline-flex items-center bg-gray-100 p-1.5 rounded-2xl border border-gray-200/90 shadow-2xs">
              <button
                type="button"
                onClick={() => handleToggleInterval('monthly')}
                className={`px-5 py-2 rounded-xl text-xs font-bold transition-all duration-200 ease-out cursor-pointer ${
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
                className={`px-5 py-2 rounded-xl text-xs font-bold transition-all duration-200 ease-out cursor-pointer ${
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
              className="inline-flex items-center bg-gray-100 p-1.5 rounded-2xl border border-gray-200/90 shadow-2xs"
            >
              <button
                type="button"
                onClick={() => handleToggleCurrency('INR')}
                aria-pressed={billingCurrency === 'INR'}
                className={`px-5 py-2 rounded-xl text-xs font-bold transition-all duration-200 ease-out cursor-pointer ${
                  billingCurrency === 'INR'
                    ? 'bg-white text-gray-950 shadow-xs'
                    : 'text-gray-600 hover:text-gray-950'
                }`}
              >
                INR
              </button>
              <button
                type="button"
                onClick={() => handleToggleCurrency('USD')}
                aria-pressed={billingCurrency === 'USD'}
                className={`px-5 py-2 rounded-xl text-xs font-bold transition-all duration-200 ease-out cursor-pointer ${
                  billingCurrency === 'USD'
                    ? 'bg-[#CAE6D1] text-[#182B1E] shadow-xs'
                    : 'text-gray-600 hover:text-gray-950'
                }`}
              >
                USD
              </button>
            </div>
          </div>

          {/* Confirmation Toast near Billing Toggle when Yearly Selected */}
          {showYearlyToast && (
            <div className="bg-gray-900 text-white text-xs font-bold px-4 py-2 rounded-xl shadow-xl flex items-center space-x-2 animate-in fade-in slide-in-from-top-1 duration-200 whitespace-nowrap">
              <CheckCircle2 className="w-4 h-4 text-[#CAE6D1] shrink-0" />
              <span>Your yearly discount has been applied!</span>
              <button
                type="button"
                onClick={() => setShowYearlyToast(false)}
                className="text-gray-400 hover:text-white ml-1.5 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* 5-Plan Responsive Pricing Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4 lg:gap-5 xl:gap-6 items-stretch w-full">
          {plansList.map((plan) => {
            const isCurrent = currentPlan === plan.id;
            const isLoading = loadingPlanId === plan.id;
            const isPro = plan.isPopular;
            const isGrowth = plan.isBestValue;
            const displayPrice = getPlanDisplayPrice(plan, billingInterval, billingCurrency);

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
                    {isYearly && plan.id !== 'free' && displayPrice.normalAnnualFormatted && (
                      <div className="text-xs text-gray-400 font-medium line-through tabular-nums transition-colors duration-200">
                        {displayPrice.normalAnnualFormatted}/year
                      </div>
                    )}

                    <div className="flex items-baseline space-x-1">
                      <span className="text-3xl sm:text-4xl font-black text-gray-950 tabular-nums transition-colors duration-200">
                        {displayPrice.priceFormatted}
                      </span>
                      <span className="text-xs font-semibold text-gray-500">{displayPrice.periodLabel}</span>
                    </div>

                    {/* Actual Yearly Savings Badge */}
                    {isYearly && plan.id !== 'free' && displayPrice.savingsFormatted && (
                      <div className="mt-1.5">
                        <span className="inline-flex items-center text-[10px] font-black px-2 py-0.5 rounded-full bg-[#CAE6D1]/65 text-[#1F3A28] border border-[#A4CEB0] tabular-nums transition-colors duration-200">
                          Save {displayPrice.savingsFormatted} yearly
                        </span>
                      </div>
                    )}

                    <p className="text-[11px] text-gray-400 font-medium mt-1">
                      {plan.id === 'free'
                        ? 'Free forever'
                        : isYearly
                        ? `Billed yearly in ${billingCurrency}`
                        : `Billed monthly in ${billingCurrency}`}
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
                          <Check className={`w-4 h-4 mr-2.5 shrink-0 mt-0.5 ${
                            isPro ? 'text-[#386646]' : isGrowth ? 'text-blue-600' : 'text-gray-700'
                          }`} />
                          <span className="break-normal">{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Bottom CTA Button */}
                <div className="pt-6 mt-6 border-t border-gray-100 flex items-center space-x-2">
                  <button
                    type="button"
                    disabled={isCurrent || isLoading}
                    onClick={() => handleSelectPlan(plan)}
                    className={`flex-1 py-3 px-4 rounded-xl text-xs font-bold transition-all flex items-center justify-center space-x-2 cursor-pointer shadow-xs whitespace-nowrap disabled:opacity-60 disabled:cursor-default ${
                      isCurrent
                        ? 'bg-gray-100 text-gray-500 border border-gray-200'
                        : isPro
                        ? 'bg-[#CAE6D1] hover:bg-[#B5D9BF] text-[#182B1E] border border-[#9CC7A8] shadow-[#CAE6D1]/50 shadow-md'
                        : isGrowth
                        ? 'bg-blue-600 hover:bg-blue-700 text-white shadow-blue-600/20 shadow-md'
                        : plan.id === 'free'
                        ? 'bg-white hover:bg-gray-50 text-gray-900 border border-gray-300'
                        : 'bg-gray-900 hover:bg-black text-white'
                    }`}
                  >
                    {isLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Processing Checkout...</span>
                      </>
                    ) : isCurrent ? (
                      <span>Current Plan</span>
                    ) : plan.id === 'free' ? (
                      <span>Get Started Free</span>
                    ) : (
                      <>
                        <Zap className="w-3.5 h-3.5 fill-current" />
                        <span>Upgrade to {plan.name}</span>
                      </>
                    )}
                  </button>

                  {/* Reset option if loading */}
                  {isLoading && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        resetCheckout(true);
                      }}
                      className="py-2.5 px-3 rounded-xl border border-gray-300 bg-white hover:bg-gray-100 text-xs font-semibold text-gray-700 cursor-pointer shadow-2xs shrink-0"
                      title="Cancel checkout and reset"
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Trust & Guarantee Badges */}
        <div className="max-w-6xl mx-auto pt-8 border-t border-gray-200/80">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 text-center">
            <div className="flex flex-col items-center space-y-2 p-4 rounded-2xl bg-white border border-gray-100 shadow-2xs">
              <div className="w-10 h-10 rounded-xl bg-[#CAE6D1]/65 text-[#386646] flex items-center justify-center">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <h4 className="text-xs font-bold text-gray-900">Direct Channel Connections</h4>
              <p className="text-[11px] text-gray-500">
                Connect cleanly via official platform logins for Instagram, Facebook, LinkedIn, and Threads.
              </p>
            </div>

            <div className="flex flex-col items-center space-y-2 p-4 rounded-2xl bg-white border border-gray-100 shadow-2xs">
              <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                <Lock className="w-5 h-5" />
              </div>
              <h4 className="text-xs font-bold text-gray-900">100% Secure Encrypted Payments</h4>
              <p className="text-[11px] text-gray-500">
                Pay securely with UPI, Netbanking, Debit, or Credit cards. Encrypted and verified.
              </p>
            </div>

            <div className="flex flex-col items-center space-y-2 p-4 rounded-2xl bg-white border border-gray-100 shadow-2xs">
              <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
                <Users className="w-5 h-5" />
              </div>
              <h4 className="text-xs font-bold text-gray-900">Cancel Anytime</h4>
              <p className="text-[11px] text-gray-500">
                Cancel your subscription with 1-click in account settings. All customer data and posts remain preserved.
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
