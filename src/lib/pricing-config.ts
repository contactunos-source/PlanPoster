// ==============================================================================
// POSTINGTUBE — OFFICIAL PRICING & SUBSCRIPTION CONFIGURATION & TYPES
// (Client-safe: no Node.js filesystem imports)
// ==============================================================================

export type PlanId = 'free' | 'starter' | 'pro' | 'growth' | 'agency';

export type BillingInterval = 'monthly' | 'yearly';
export type BillingCurrency = 'INR' | 'USD';

export type SubscriptionStatus =
  | 'free'
  | 'pending'
  | 'active'
  | 'past_due'
  | 'cancelled'
  | 'expired'
  | 'failed';

export interface SubscriptionPlan {
  id: PlanId;
  name: string;
  tagline: string;
  priceInr: number;
  yearlyPriceInr: number;
  normalAnnualPriceInr: number;
  yearlySavingsInr: number;
  priceUsd: number;
  yearlyPriceUsd: number;
  normalAnnualPriceUsd: number;
  yearlySavingsUsd: number;
  channelsLimit: number;
  monthlyPostsLimit: number; // 10 for free, -1 for unlimited
  userLimit: number;
  analyticsTier: 'basic' | 'advanced';
  isPopular?: boolean;
  isBestValue?: boolean;
  badge?: string;
  features: string[];
  // Backwards compatibility fields
  maxChannels: number;
  pricePerChannelInr: number;
  pricePerChannelUsd: number;
  monthlyPostsPerChannel: number;
  maxMonthlyPostsTotal: number;
  scheduledPostsPerChannel: number;
}

export const FREE_MONTHLY_POST_LIMIT = 10;

/**
 * 1. OFFICIAL POSTINGTUBE PRICING MATRIX
 * Monthly & Yearly Plans:
 * Free: 3 channels, ₹0/mo ($0/mo), 10 successful or scheduled posts/month (shared across all accounts; failed posts excluded)
 * Starter: 5 channels, ₹999/mo | ₹9,999/yr — $10/mo | $100/yr (Normal: $120, Save: $20)
 * Pro: 10 channels, ₹1,999/mo | ₹19,999/yr — $20/mo | $215/yr (Normal: $240, Save: $25) [Most Popular]
 * Growth: 15 channels, ₹2,999/mo | ₹29,999/yr — $30/mo | $320/yr (Normal: $360, Save: $40) [Best Value]
 * Agency: 30 channels, ₹5,999/mo | ₹63,999/yr — $60/mo | $690/yr (Normal: $720, Save: $30)
 */
export const OFFICIAL_PLANS: Record<PlanId, SubscriptionPlan> = {
  free: {
    id: 'free',
    name: 'Free',
    tagline: 'Get Started',
    priceInr: 0,
    yearlyPriceInr: 0,
    normalAnnualPriceInr: 0,
    yearlySavingsInr: 0,
    priceUsd: 0,
    yearlyPriceUsd: 0,
    normalAnnualPriceUsd: 0,
    yearlySavingsUsd: 0,
    channelsLimit: 3,
    monthlyPostsLimit: FREE_MONTHLY_POST_LIMIT,
    userLimit: 1,
    analyticsTier: 'basic',
    features: [
      '3 connected social accounts',
      '10 successful or scheduled posts per month (shared across channels)',
      'Failed posts never count toward monthly quota',
      'Core scheduling and publishing',
      'Basic analytics',
      '1 user',
      'Access to core supported publishing features',
    ],
    maxChannels: 3,
    pricePerChannelInr: 0,
    pricePerChannelUsd: 0,
    monthlyPostsPerChannel: FREE_MONTHLY_POST_LIMIT,
    maxMonthlyPostsTotal: FREE_MONTHLY_POST_LIMIT,
    scheduledPostsPerChannel: FREE_MONTHLY_POST_LIMIT,
  },
  starter: {
    id: 'starter',
    name: 'Starter',
    tagline: 'Start Growing',
    priceInr: 999,
    yearlyPriceInr: 9999,
    normalAnnualPriceInr: 11988,
    yearlySavingsInr: 1989,
    priceUsd: 10,
    yearlyPriceUsd: 100,
    normalAnnualPriceUsd: 120,
    yearlySavingsUsd: 20,
    channelsLimit: 5,
    monthlyPostsLimit: -1,
    userLimit: 1,
    analyticsTier: 'basic',
    features: [
      '5 connected channels',
      'Unlimited posts',
      'Core scheduling and publishing',
      'Social account management',
      'Post calendar',
      'Basic publishing insights',
      '1 user',
    ],
    maxChannels: 5,
    pricePerChannelInr: 999 / 5,
    pricePerChannelUsd: 10 / 5,
    monthlyPostsPerChannel: -1,
    maxMonthlyPostsTotal: -1,
    scheduledPostsPerChannel: -1,
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    tagline: 'Most Popular',
    priceInr: 1999,
    yearlyPriceInr: 19999,
    normalAnnualPriceInr: 23988,
    yearlySavingsInr: 3989,
    priceUsd: 20,
    yearlyPriceUsd: 215,
    normalAnnualPriceUsd: 240,
    yearlySavingsUsd: 25,
    channelsLimit: 10,
    monthlyPostsLimit: -1,
    userLimit: 1,
    analyticsTier: 'advanced',
    isPopular: true,
    badge: 'MOST POPULAR',
    features: [
      '10 connected channels',
      'Unlimited posts',
      'Advanced analytics',
      'Publishing performance insights',
      'Post history and management',
      'Supported platform integrations',
      '1 user',
    ],
    maxChannels: 10,
    pricePerChannelInr: 1999 / 10,
    pricePerChannelUsd: 20 / 10,
    monthlyPostsPerChannel: -1,
    maxMonthlyPostsTotal: -1,
    scheduledPostsPerChannel: -1,
  },
  growth: {
    id: 'growth',
    name: 'Growth',
    tagline: 'Scale Your Business',
    priceInr: 2999,
    yearlyPriceInr: 29999,
    normalAnnualPriceInr: 35988,
    yearlySavingsInr: 5989,
    priceUsd: 30,
    yearlyPriceUsd: 320,
    normalAnnualPriceUsd: 360,
    yearlySavingsUsd: 40,
    channelsLimit: 15,
    monthlyPostsLimit: -1,
    userLimit: 1,
    analyticsTier: 'advanced',
    isBestValue: true,
    badge: 'BEST VALUE',
    features: [
      '15 connected channels',
      'Unlimited posts',
      'Advanced analytics and reporting',
      'Multi-account management',
      'Publishing performance tracking',
      'Complete scheduling workflow',
      'Priority support',
      '1 user',
    ],
    maxChannels: 15,
    pricePerChannelInr: 2999 / 15,
    pricePerChannelUsd: 30 / 15,
    monthlyPostsPerChannel: -1,
    maxMonthlyPostsTotal: -1,
    scheduledPostsPerChannel: -1,
  },
  agency: {
    id: 'agency',
    name: 'Agency',
    tagline: 'Manage at Scale',
    priceInr: 5999,
    yearlyPriceInr: 63999,
    normalAnnualPriceInr: 71988,
    yearlySavingsInr: 7989,
    priceUsd: 60,
    yearlyPriceUsd: 690,
    normalAnnualPriceUsd: 720,
    yearlySavingsUsd: 30,
    channelsLimit: 30,
    monthlyPostsLimit: -1,
    userLimit: 1,
    analyticsTier: 'advanced',
    badge: 'Agency Scale',
    features: [
      '30 connected channels',
      'Unlimited posts',
      'Agency-level account management',
      'Advanced analytics and reporting',
      'Client/account organization',
      'Complete post scheduling and management',
      'Priority support',
      '1 user',
    ],
    maxChannels: 30,
    pricePerChannelInr: 5999 / 30,
    pricePerChannelUsd: 60 / 30,
    monthlyPostsPerChannel: -1,
    maxMonthlyPostsTotal: -1,
    scheduledPostsPerChannel: -1,
  },
};

/**
 * Format plan price helper
 */
export function getPlanDisplayPrice(
  plan: SubscriptionPlan,
  interval: BillingInterval,
  currency: BillingCurrency
): {
  price: number;
  priceFormatted: string;
  normalAnnualPrice?: number;
  normalAnnualFormatted?: string;
  savings?: number;
  savingsFormatted?: string;
  periodLabel: string;
} {
  const isYearly = interval === 'yearly';
  const isUsd = currency === 'USD';
  const symbol = isUsd ? '$' : '₹';

  if (plan.id === 'free') {
    return {
      price: 0,
      priceFormatted: `${symbol}0`,
      periodLabel: isYearly ? '/year' : '/month',
    };
  }

  if (isYearly) {
    const price = isUsd ? plan.yearlyPriceUsd : plan.yearlyPriceInr;
    const normal = isUsd ? plan.normalAnnualPriceUsd : plan.normalAnnualPriceInr;
    const savings = isUsd ? plan.yearlySavingsUsd : plan.yearlySavingsInr;

    return {
      price,
      priceFormatted: isUsd ? `$${price.toLocaleString()}` : `₹${price.toLocaleString('en-IN')}`,
      normalAnnualPrice: normal,
      normalAnnualFormatted: isUsd ? `$${normal.toLocaleString()}` : `₹${normal.toLocaleString('en-IN')}`,
      savings,
      savingsFormatted: isUsd ? `$${savings.toLocaleString()}` : `₹${savings.toLocaleString('en-IN')}`,
      periodLabel: '/year',
    };
  }

  const price = isUsd ? plan.priceUsd : plan.priceInr;
  return {
    price,
    priceFormatted: isUsd ? `$${price.toLocaleString()}` : `₹${price.toLocaleString('en-IN')}`,
    periodLabel: '/month',
  };
}

/**
 * Backwards compatibility proxy for existing references to PRICING_CONFIG
 */
export const PRICING_CONFIG = {
  free: {
    id: 'free',
    name: 'Free',
    pricePerChannelInr: 0,
    pricePerChannelUsd: 0,
    maxChannels: 3,
    monthlyPostsPerChannel: FREE_MONTHLY_POST_LIMIT,
    maxMonthlyPostsTotal: FREE_MONTHLY_POST_LIMIT, // 10 total successful/scheduled posts per month shared across all accounts
    scheduledPostsPerChannel: FREE_MONTHLY_POST_LIMIT,
    userLimit: 1,
    analyticsTier: 'basic' as const,
  },
  starter: {
    id: 'starter',
    name: 'Starter',
    pricePerChannelInr: 999,
    pricePerChannelUsd: 10,
    maxChannels: 5,
    monthlyPostsPerChannel: -1,
    maxMonthlyPostsTotal: -1,
    scheduledPostsPerChannel: -1,
    userLimit: 1,
    analyticsTier: 'basic' as const,
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    pricePerChannelInr: 1999,
    pricePerChannelUsd: 20,
    minChannels: 1,
    maxChannels: 10,
    monthlyPostsPerChannel: -1,
    maxMonthlyPostsTotal: -1,
    scheduledPostsPerChannel: -1,
    userLimit: 1,
    analyticsTier: 'advanced' as const,
  },
  growth: {
    id: 'growth',
    name: 'Growth',
    pricePerChannelInr: 2999,
    pricePerChannelUsd: 30,
    maxChannels: 15,
    monthlyPostsPerChannel: -1,
    maxMonthlyPostsTotal: -1,
    scheduledPostsPerChannel: -1,
    userLimit: 1,
    analyticsTier: 'advanced' as const,
  },
  agency: {
    id: 'agency',
    name: 'Agency',
    pricePerChannelInr: 5999,
    pricePerChannelUsd: 60,
    maxChannels: 30,
    monthlyPostsPerChannel: -1,
    maxMonthlyPostsTotal: -1,
    scheduledPostsPerChannel: -1,
    userLimit: 1,
    analyticsTier: 'advanced' as const,
  },
};

export interface CustomerSubscription {
  id: string;
  userId: string;
  userEmail?: string;
  planId: PlanId;
  planName: string;
  channelsCount: number; // channel capacity entitlement
  channelsLimit?: number;
  monthlyPostsLimit?: number;
  pricePerChannel?: number;
  amount: number;
  currency: 'INR' | 'USD';
  billingInterval: BillingInterval;
  status: SubscriptionStatus;
  provider: 'razorpay' | 'stripe' | 'manual';
  providerSubscriptionId?: string;
  providerPaymentId?: string;
  providerOrderId?: string;
  customerId?: string;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd?: boolean;
  cancelledAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentTransaction {
  id: string;
  userId: string;
  userEmail?: string;
  subscriptionId?: string;
  planId?: PlanId;
  amount: number;
  currency: 'INR' | 'USD';
  provider: 'razorpay' | 'stripe' | 'manual';
  providerPaymentId: string;
  providerOrderId?: string;
  status: 'succeeded' | 'failed' | 'refunded' | 'pending';
  paymentMethod?: string;
  receiptUrl?: string;
  errorCode?: string;
  errorDescription?: string;
  createdAt: string;
}

export interface MonthlyUsageRecord {
  id: string;
  userId: string;
  monthKey: string; // e.g. '2026-11'
  postsUsed: number;
  postsLimit: number;
  resetAt: string;
  createdAt: string;
  updatedAt: string;
}
