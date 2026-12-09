import { NextRequest, NextResponse } from 'next/server';
import { OFFICIAL_PLANS, SubscriptionService } from '@/lib/subscription';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { planId: rawPlanId, userId, userEmail, billingInterval = 'monthly' } = body;

    const planId = SubscriptionService.normalizePlanId(rawPlanId);
    if (planId === 'free') {
      return NextResponse.json(
        { success: false, error: 'Free plan does not require checkout' },
        { status: 400 }
      );
    }

    const planConfig = OFFICIAL_PLANS[planId];
    if (!planConfig) {
      return NextResponse.json(
        { success: false, error: `Invalid plan specified: ${rawPlanId}` },
        { status: 400 }
      );
    }

    const isYearly = billingInterval === 'yearly';
    const totalAmountInr = isYearly ? planConfig.yearlyPriceInr : planConfig.priceInr;
    const amountInPaise = totalAmountInr * 100;

    const keyId = (process.env.RAZORPAY_KEY_ID || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || '').trim();
    const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
    const hasConfiguredKeys =
      Boolean(keyId && keySecret) &&
      !keyId.includes('placeholder') &&
      !keySecret.includes('placeholder');

    if (!hasConfiguredKeys) {
      return NextResponse.json(
        {
          success: false,
          code: 'RAZORPAY_NOT_CONFIGURED',
          error:
            'Paid upgrades are paused during our Free Open Beta test — use the Free plan with no card required, and message us via Feedback in the dashboard if you need higher beta limits.',
        },
        { status: 503 }
      );
    }

    const receipt = `rcpt_${planId}_${Date.now()}`.slice(0, 40);
    const basicAuth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
    const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Basic ${basicAuth}`,
      },
      body: JSON.stringify({
        amount: amountInPaise,
        currency: 'INR',
        receipt,
        notes: {
          planId,
          planName: planConfig.name,
          channelsLimit: planConfig.channelsLimit,
          billingInterval: isYearly ? 'yearly' : 'monthly',
          userId: userId || 'customer',
          userEmail: userEmail || '',
        },
      }),
    });

    const rzpData = await rzpRes.json().catch(() => ({}));
    if (!rzpRes.ok || !rzpData?.id) {
      console.warn('[Razorpay API] Order creation failed:', rzpRes.status, rzpData);
      return NextResponse.json(
        {
          success: false,
          code: 'RAZORPAY_ORDER_FAILED',
          error:
            rzpData?.error?.description ||
            'Unable to initialize Razorpay order right now. Please try again.',
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      order: {
        id: rzpData.id,
        amount: amountInPaise,
        currency: 'INR',
        planId,
        planName: planConfig.name,
        channelsLimit: planConfig.channelsLimit,
        totalAmount: totalAmountInr,
        keyId,
        user: {
          id: userId,
          email: userEmail,
        },
      },
    });
  } catch (err: unknown) {
    console.error('[RazorpayCreateOrder] Error:', err);
    const message = err instanceof Error ? err.message : 'Failed to initialize Razorpay order';
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}
