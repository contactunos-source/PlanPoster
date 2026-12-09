'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { OFFICIAL_PLANS, PlanId, BillingInterval } from '@/lib/pricing-config';
import { supabase } from '@/lib/supabase';

interface RazorpayPaymentSuccessResponse {
  razorpay_order_id?: string;
  razorpay_payment_id?: string;
  razorpay_signature?: string;
}

interface RazorpayPaymentFailedResponse {
  error?: {
    description?: string;
  };
}

interface RazorpayInstance {
  open: () => void;
  close?: () => void;
  on: (event: string, handler: (resp: RazorpayPaymentFailedResponse) => void) => void;
}

interface RazorpayConstructor {
  new (options: Record<string, unknown>): RazorpayInstance;
}

declare global {
  interface Window {
    Razorpay?: RazorpayConstructor;
  }
}

/**
 * Restores document scroll/interaction locks and removes any orphaned Razorpay modal overlays.
 */
export function cleanupRazorpayDomAndLocks(): void {
  if (typeof document === 'undefined') return;

  try {
    document.body.style.overflow = '';
    document.body.style.overflowY = '';
    document.body.style.position = '';
    document.body.style.top = '';
    document.body.style.paddingRight = '';
    document.body.style.pointerEvents = '';

    document.documentElement.style.overflow = '';
    document.documentElement.style.overflowY = '';
    document.documentElement.style.pointerEvents = '';

    document.body.classList.remove('razorpay-lock-scroll');
    document.documentElement.classList.remove('razorpay-lock-scroll');

    const staleOverlays = document.querySelectorAll(
      '.razorpay-container, .razorpay-backdrop, iframe[src*="razorpay"], div[class*="razorpay"]'
    );
    staleOverlays.forEach((node) => {
      try {
        node.remove();
      } catch {}
    });
  } catch {}
}

function loadRazorpayScript(signal?: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') return resolve(false);
    if (window.Razorpay) return resolve(true);
    if (signal?.aborted) return resolve(false);

    // Clean up any stale failed script tag before re-attempting
    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src*="checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existingScript) {
      existingScript.remove();
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;

    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      if (!ok) {
        try {
          script.remove();
        } catch {}
      }
      resolve(ok);
    };

    const timeoutId = setTimeout(() => finish(false), 8000);
    if (signal) {
      signal.addEventListener('abort', () => finish(false), { once: true });
    }

    script.onload = () => finish(Boolean(window.Razorpay));
    script.onerror = () => finish(false);
    document.body.appendChild(script);
  });
}

export interface StartCheckoutParams {
  planId: PlanId;
  billingInterval: BillingInterval;
  onSuccess?: (planId: PlanId) => void;
}

const FREE_OPEN_BETA_MESSAGE =
  'Paid upgrades are paused during our Free Open Beta test — start testing free with no card required, and message us via Feedback inside the dashboard if you need extra channels!';

let cachedBillingEnabled: boolean | null = null;
let inflightBillingCheck: Promise<boolean> | null = null;

async function resolveBillingEnabled(): Promise<boolean> {
  if (cachedBillingEnabled !== null) return cachedBillingEnabled;
  if (inflightBillingCheck) return inflightBillingCheck;

  inflightBillingCheck = fetch('/api/billing/plans')
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => {
      const enabled = data?.billingEnabled === true;
      cachedBillingEnabled = enabled;
      return enabled;
    })
    .catch(() => false)
    .finally(() => {
      inflightBillingCheck = null;
    });

  return inflightBillingCheck;
}

export function useRazorpayCheckout() {
  const [loadingPlanId, setLoadingPlanId] = useState<PlanId | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [isBetaFreeMode, setIsBetaFreeMode] = useState<boolean>(cachedBillingEnabled === false);
  const attemptIdRef = useRef<number>(0);
  const safetyTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;
    resolveBillingEnabled().then((enabled) => {
      if (active) {
        setIsBetaFreeMode(!enabled);
      }
    });
    return () => {
      active = false;
    };
  }, []);
  const rzpInstanceRef = useRef<RazorpayInstance | null>(null);

  const resetCheckout = useCallback((clearError: boolean = true) => {
    attemptIdRef.current += 1;

    if (safetyTimeoutRef.current) {
      clearTimeout(safetyTimeoutRef.current);
      safetyTimeoutRef.current = null;
    }

    if (abortControllerRef.current) {
      try {
        abortControllerRef.current.abort();
      } catch {}
      abortControllerRef.current = null;
    }

    if (rzpInstanceRef.current) {
      try {
        if (typeof rzpInstanceRef.current.close === 'function') {
          rzpInstanceRef.current.close();
        }
      } catch {}
      rzpInstanceRef.current = null;
    }

    cleanupRazorpayDomAndLocks();
    setLoadingPlanId(null);
    if (clearError) {
      setCheckoutError(null);
    }
  }, []);

  useEffect(() => {
    return () => {
      resetCheckout(false);
    };
  }, [resetCheckout]);

  const startCheckout = useCallback(
    async ({ planId, billingInterval, onSuccess }: StartCheckoutParams) => {
      // Cancel any prior pending attempt cleanly before starting a new one
      resetCheckout(true);

      const attemptId = ++attemptIdRef.current;
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setLoadingPlanId(planId);
      setCheckoutError(null);

      safetyTimeoutRef.current = setTimeout(() => {
        if (attemptIdRef.current === attemptId) {
          resetCheckout(false);
        }
      }, 20000);

      let userId = 'usr_customer';
      let userEmail = 'customer@planposter.com';
      let userName = 'Plan Poster Creator';

      if (supabase) {
        try {
          const {
            data: { session },
          } = await supabase.auth.getSession();
          if (session?.user) {
            userId = session.user.id;
            userEmail = session.user.email || userEmail;
            userName =
              session.user.user_metadata?.full_name ||
              userEmail.split('@')[0] ||
              'Plan Poster Creator';
          }
        } catch {}
      }

      if (attemptIdRef.current !== attemptId || controller.signal.aborted) {
        return;
      }

      try {
        const billingEnabled = await resolveBillingEnabled();
        if (attemptIdRef.current !== attemptId || controller.signal.aborted) {
          return;
        }
        if (!billingEnabled) {
          setIsBetaFreeMode(true);
          if (safetyTimeoutRef.current) clearTimeout(safetyTimeoutRef.current);
          setCheckoutError(FREE_OPEN_BETA_MESSAGE);
          setLoadingPlanId(null);
          return;
        }

        const orderRes = await fetch('/api/billing/razorpay/create-order', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            planId,
            billingInterval,
            currency: 'INR',
            userId,
            userEmail,
          }),
        });

        if (attemptIdRef.current !== attemptId || controller.signal.aborted) {
          return;
        }

        const orderData = await orderRes.json().catch(() => null);
        if (!orderRes.ok || !orderData?.success || !orderData?.order?.keyId || !orderData?.order?.id) {
          throw new Error(
            orderData?.error || 'Failed to initialize secure Razorpay checkout order.'
          );
        }

        const scriptLoaded = await loadRazorpayScript(controller.signal);
        if (attemptIdRef.current !== attemptId || controller.signal.aborted) {
          return;
        }
        if (!scriptLoaded || typeof window.Razorpay !== 'function') {
          throw new Error(
            'Unable to load Razorpay payment checkout. Please check your connection and try again.'
          );
        }

        const planConfig = OFFICIAL_PLANS[planId];
        const { order } = orderData;
        const intervalLabel = billingInterval === 'yearly' ? 'Yearly' : 'Monthly';

        const options = {
          key: order.keyId,
          amount: order.amount,
          currency: 'INR',
          name: 'Plan Poster',
          description: `${planConfig.name} Plan • ${planConfig.channelsLimit} Channels • ${intervalLabel}`,
          order_id: order.id,
          prefill: {
            name: userName,
            email: userEmail,
          },
          theme: {
            color: planId === 'growth' ? '#2563eb' : '#386646',
          },
          handler: async function (response: RazorpayPaymentSuccessResponse) {
            if (safetyTimeoutRef.current) clearTimeout(safetyTimeoutRef.current);
            cleanupRazorpayDomAndLocks();

            try {
              const verifyRes = await fetch('/api/billing/razorpay/verify', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  razorpay_order_id: response.razorpay_order_id || order.id,
                  razorpay_payment_id: response.razorpay_payment_id,
                  razorpay_signature: response.razorpay_signature,
                  planId,
                  billingInterval,
                  currency: 'INR',
                  userId,
                  userEmail,
                  amount: order.totalAmount,
                }),
              });

              const verifyData = await verifyRes.json().catch(() => null);
              if (verifyRes.ok && verifyData?.success) {
                setLoadingPlanId(null);
                onSuccess?.(planId);
              } else {
                setCheckoutError(verifyData?.error || 'Payment verification failed.');
                setLoadingPlanId(null);
              }
            } catch (vErr: unknown) {
              setCheckoutError(
                vErr instanceof Error ? vErr.message : 'Verification network error.'
              );
              setLoadingPlanId(null);
            }
          },
          modal: {
            ondismiss: function () {
              if (safetyTimeoutRef.current) clearTimeout(safetyTimeoutRef.current);
              rzpInstanceRef.current = null;
              cleanupRazorpayDomAndLocks();
              if (attemptIdRef.current === attemptId) {
                setLoadingPlanId(null);
              }
            },
            escape: true,
            backdropclose: true,
            handleback: true,
          },
        };

        const instance = new window.Razorpay(options);
        rzpInstanceRef.current = instance;

        instance.on('payment.failed', function (resp: RazorpayPaymentFailedResponse) {
          if (safetyTimeoutRef.current) clearTimeout(safetyTimeoutRef.current);
          rzpInstanceRef.current = null;
          cleanupRazorpayDomAndLocks();
          if (attemptIdRef.current === attemptId) {
            setCheckoutError(
              `Payment cancelled: ${resp?.error?.description || 'Transaction was not completed'}`
            );
            setLoadingPlanId(null);
          }
        });

        instance.open();
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }
        if (attemptIdRef.current !== attemptId) {
          return;
        }
        if (safetyTimeoutRef.current) clearTimeout(safetyTimeoutRef.current);
        cleanupRazorpayDomAndLocks();
        setCheckoutError(err instanceof Error ? err.message : 'Failed to launch checkout.');
        setLoadingPlanId(null);
      }
    },
    [resetCheckout]
  );

  return {
    loadingPlanId,
    checkoutError,
    isBetaFreeMode,
    setCheckoutError,
    startCheckout,
    resetCheckout,
  };
}
