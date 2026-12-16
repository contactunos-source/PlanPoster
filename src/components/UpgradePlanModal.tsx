'use client';

import React, { useState } from 'react';
import {
  X,
  Check,
  Loader2,
  Lock,
  ShieldCheck,
  CheckCircle2,
} from 'lucide-react';
import { PlanPosterLogo } from './PlanPosterLogo';
import {
  OFFICIAL_PLANS,
  PlanId,
  SubscriptionPlan,
  BillingInterval,
  BillingCurrency,
  getPlanDisplayPrice,
} from '@/lib/pricing-config';
import { useRazorpayCheckout } from '@/lib/razorpayCheckout';

interface UpgradePlanModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentPlan?: string;
  channelsCount?: number;
  onPlanUpdated?: () => void;
}

export const UpgradePlanModal: React.FC<UpgradePlanModalProps> = ({
  isOpen,
  onClose,
  currentPlan = 'Free',
  onPlanUpdated,
}) => {
  const [selectedPlanId, setSelectedPlanId] = useState<PlanId>('pro');
  const [billingInterval, setBillingInterval] = useState<BillingInterval>('monthly');
  const [billingCurrency, setBillingCurrency] = useState<BillingCurrency>('USD');
  const [showYearlyToast, setShowYearlyToast] = useState(false);

  const {
    loadingPlanId,
    checkoutError: errorMsg,
    setCheckoutError: setErrorMsg,
    startCheckout,
    resetCheckout,
  } = useRazorpayCheckout();
  const isLoading = Boolean(loadingPlanId);

  if (!isOpen) return null;

  const currentNormalized = (currentPlan || '').toLowerCase();
  const paidPlans: SubscriptionPlan[] = [
    OFFICIAL_PLANS.starter,
    OFFICIAL_PLANS.pro,
    OFFICIAL_PLANS.growth,
    OFFICIAL_PLANS.agency,
  ];

  const handleCloseModal = () => {
    resetCheckout(true);
    onClose();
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

  const handleToggleCurrency = (currency: BillingCurrency) => {
    if (currency === billingCurrency) return;
    resetCheckout(true);
    setBillingCurrency(currency);
  };

  const handleSelectPlan = (planId: PlanId) => {
    if (currentNormalized === planId) return;
    setSelectedPlanId(planId);
    resetCheckout(true);
  };

  const handleCheckout = async () => {
    await startCheckout({
      planId: selectedPlanId,
      billingInterval,
      onSuccess: () => {
        if (onPlanUpdated) onPlanUpdated();
        onClose();
        window.location.reload();
      },
    });
  };

  const activePlanConfig = OFFICIAL_PLANS[selectedPlanId];
  const isYearly = billingInterval === 'yearly';
  const activeDisplayPrice = getPlanDisplayPrice(activePlanConfig, billingInterval, billingCurrency);
  const activePriceFormatted = activeDisplayPrice.priceFormatted;
  const activePeriodLabel = activeDisplayPrice.periodLabel;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="relative w-full max-w-5xl bg-white rounded-3xl shadow-2xl border border-gray-100 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Header with Official Plan Poster Logo */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 bg-gray-50/50 shrink-0">
          <div className="flex items-center space-x-3">
            <PlanPosterLogo size="sm" />
            <div className="border-l border-gray-200 pl-3">
              <h2 className="text-base font-black text-gray-950">Upgrade Your Plan</h2>
              <p className="text-[11px] text-gray-500">Connect more social channels with unlimited post scheduling.</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCloseModal}
            className="p-1.5 rounded-xl hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 space-y-6 overflow-y-auto">
          {errorMsg && (
            <div className="bg-rose-50 border border-rose-200 text-rose-800 p-3 rounded-2xl text-xs flex items-center justify-between">
              <span>{errorMsg}</span>
              <button onClick={() => setErrorMsg(null)} className="font-bold text-rose-600 ml-2 cursor-pointer">
                Dismiss
              </button>
            </div>
          )}

          {/* Monthly / Yearly & INR / USD Toggles */}
          <div className="flex flex-col items-center justify-center space-y-2.5">
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <div className="inline-flex items-center bg-gray-100 p-1 rounded-xl border border-gray-200 shadow-2xs">
                <button
                  type="button"
                  onClick={() => handleToggleInterval('monthly')}
                  className={`px-5 py-2 rounded-lg text-xs font-bold transition-all duration-200 ease-out cursor-pointer ${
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
                  className={`px-5 py-2 rounded-lg text-xs font-bold transition-all duration-200 ease-out cursor-pointer ${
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
                className="inline-flex items-center bg-gray-100 p-1 rounded-xl border border-gray-200 shadow-2xs"
              >
                <button
                  type="button"
                  onClick={() => handleToggleCurrency('INR')}
                  aria-pressed={billingCurrency === 'INR'}
                  className={`px-5 py-2 rounded-lg text-xs font-bold transition-all duration-200 ease-out cursor-pointer ${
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
                  className={`px-5 py-2 rounded-lg text-xs font-bold transition-all duration-200 ease-out cursor-pointer ${
                    billingCurrency === 'USD'
                      ? 'bg-[#CAE6D1] text-[#182B1E] shadow-xs'
                      : 'text-gray-600 hover:text-gray-950'
                  }`}
                >
                  USD
                </button>
              </div>
            </div>

            {/* Toast when yearly selected (positioned under toggle so it is never clipped) */}
            {showYearlyToast && (
              <div className="bg-gray-900 text-white text-[11px] font-bold px-3.5 py-1.5 rounded-xl shadow-lg flex items-center space-x-1.5 animate-in fade-in slide-in-from-top-1 duration-150 whitespace-nowrap">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#CAE6D1] shrink-0" />
                <span>Your yearly discount has been applied!</span>
                <button
                  type="button"
                  onClick={() => setShowYearlyToast(false)}
                  className="text-gray-400 hover:text-white ml-1 text-xs font-bold cursor-pointer"
                >
                  ✕
                </button>
              </div>
            )}
          </div>

          {/* Plan Selector Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {paidPlans.map((plan) => {
              const isSelected = selectedPlanId === plan.id;
              const isCurrent = currentNormalized === plan.id;
              const displayPrice = getPlanDisplayPrice(plan, billingInterval, billingCurrency);

              return (
                <div
                  key={plan.id}
                  onClick={() => handleSelectPlan(plan.id)}
                  className={`relative p-5 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between ${
                    isCurrent
                      ? 'bg-gray-50 border-gray-200 opacity-60 cursor-default'
                      : isSelected
                      ? plan.id === 'growth'
                        ? 'bg-blue-50/30 border-blue-500 shadow-md ring-2 ring-blue-500/10'
                        : 'bg-[#CAE6D1]/35 border-[#7AAE8A] shadow-md ring-2 ring-[#CAE6D1]/45'
                      : 'bg-white border-gray-200 hover:border-gray-300'
                  }`}
                >
                  {plan.badge && (
                    <span className={`absolute -top-2.5 right-3 text-[9px] font-black uppercase px-2 py-0.5 rounded-full shadow-xs ${
                      plan.id === 'growth' ? 'bg-blue-600 text-white' : 'bg-[#CAE6D1] text-[#182B1E] border border-[#9CC7A8]'
                    }`}>
                      {plan.badge}
                    </span>
                  )}

                  <div className="space-y-3">
                    <div>
                      <h4 className="text-base font-black text-gray-950">{plan.name}</h4>
                      <p className="text-[11px] text-gray-500">{plan.tagline}</p>
                    </div>

                    <div className="pt-1">
                      {isYearly && displayPrice.normalAnnualFormatted && (
                        <div className="text-[11px] text-gray-400 line-through font-medium tabular-nums">
                          {displayPrice.normalAnnualFormatted}/year
                        </div>
                      )}
                      <div className="text-2xl font-black text-gray-950 tabular-nums">
                        {displayPrice.priceFormatted}
                        <span className="text-xs font-semibold text-gray-500">{displayPrice.periodLabel}</span>
                      </div>
                      {isYearly && displayPrice.savingsFormatted && (
                        <div className="mt-1">
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#CAE6D1]/65 text-[#1F3A28] border border-[#A4CEB0] tabular-nums">
                            Save {displayPrice.savingsFormatted} yearly
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="bg-gray-100/70 rounded-xl px-2.5 py-1 text-[11px] font-bold text-gray-700">
                      {plan.channelsLimit} Connected Channels
                    </div>

                    <ul className="space-y-1.5 pt-1 text-[11px] text-gray-600">
                      <li className="flex items-center space-x-1.5">
                        <Check className="w-3.5 h-3.5 text-[#386646] shrink-0" />
                        <span>Unlimited posts</span>
                      </li>
                      <li className="flex items-center space-x-1.5">
                        <Check className="w-3.5 h-3.5 text-[#386646] shrink-0" />
                        <span>{plan.channelsLimit} channel slots</span>
                      </li>
                      <li className="flex items-center space-x-1.5">
                        <Check className="w-3.5 h-3.5 text-[#386646] shrink-0" />
                        <span>{plan.analyticsTier === 'advanced' ? 'Advanced' : 'Basic'} analytics</span>
                      </li>
                    </ul>
                  </div>

                  <div className="pt-3 mt-3 border-t border-gray-100">
                    <span className={`text-[11px] font-bold block text-center ${
                      isCurrent
                        ? 'text-gray-400'
                        : isSelected
                        ? 'text-[#1F3A28] font-extrabold'
                        : 'text-gray-500'
                    }`}>
                      {isCurrent ? 'Current Plan' : isSelected ? 'Selected' : 'Select Plan'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Selected Plan Summary & Checkout Action */}
          <div className="bg-gray-50 rounded-2xl p-5 border border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center space-x-2">
                <span className="text-sm font-black text-gray-950">{activePlanConfig.name} Plan</span>
                <span className="text-xs font-bold text-[#1F3A28] bg-[#CAE6D1]/65 border border-[#A4CEB0] px-2 py-0.5 rounded-full">
                  {activePriceFormatted} {activePeriodLabel}
                </span>
                {isYearly && activeDisplayPrice.savingsFormatted && (
                  <span className="text-[10px] font-bold text-[#1F3A28] bg-[#CAE6D1]/90 px-2 py-0.5 rounded-full tabular-nums">
                    Save {activeDisplayPrice.savingsFormatted}
                  </span>
                )}
              </div>
              <p className="text-xs text-gray-500">
                Includes {activePlanConfig.channelsLimit} channels and unlimited post scheduling across all accounts.
              </p>
            </div>

            <div className="flex items-center space-x-2">
              <button
                type="button"
                disabled={isLoading || currentNormalized === selectedPlanId}
                onClick={handleCheckout}
                className="py-3 px-6 rounded-xl bg-[#CAE6D1] hover:bg-[#B5D9BF] text-[#182B1E] border border-[#9CC7A8] font-bold text-xs flex items-center justify-center space-x-2 shadow-md transition-all cursor-pointer disabled:opacity-50"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Processing Checkout...</span>
                  </>
                ) : currentNormalized === selectedPlanId ? (
                  <span>Already Subscribed</span>
                ) : (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    <span>Pay {activePriceFormatted} &amp; Upgrade</span>
                  </>
                )}
              </button>

              {/* Reset button if checkout was cancelled or pending */}
              {isLoading && (
                <button
                  type="button"
                  onClick={() => resetCheckout(true)}
                  className="py-2.5 px-3 rounded-xl border border-gray-300 bg-white hover:bg-gray-100 text-xs font-semibold text-gray-700 cursor-pointer shadow-2xs"
                  title="Cancel checkout and reset selection"
                >
                  Reset
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3 bg-gray-50 border-t border-gray-100 flex items-center justify-between text-[11px] text-gray-500 shrink-0">
          <div className="flex items-center space-x-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#386646]" />
            <span>100% Secure 256-bit encrypted payment verification.</span>
          </div>
          <button
            type="button"
            onClick={handleCloseModal}
            className="font-semibold text-gray-600 hover:text-gray-900 cursor-pointer"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};
