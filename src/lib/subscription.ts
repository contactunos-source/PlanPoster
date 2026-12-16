import { supabase } from '@/lib/supabase';
import { createClient } from '@supabase/supabase-js';
import {
  PRICING_CONFIG,
  OFFICIAL_PLANS,
  FREE_MONTHLY_POST_LIMIT,
  PlanId,
  SubscriptionPlan,
  CustomerSubscription,
  PaymentTransaction,
  SubscriptionStatus,
} from './pricing-config';

export * from './pricing-config';

// Safe Node.js modules resolver that does not get bundled into browser client
function getNodeModules() {
  if (typeof window === 'undefined') {
    try {
      const fs = eval('require')('fs');
      const path = eval('require')('path');
      return { fs, path };
    } catch {}
  }
  return null;
}

function getDataPaths() {
  const node = getNodeModules();
  if (!node) return { dataDir: '', subFile: '', txnFile: '', usageFile: '' };
  const dataDir = node.path.join(process.cwd(), 'src', 'data');
  const subFile = node.path.join(dataDir, 'subscriptions.json');
  const txnFile = node.path.join(dataDir, 'payment_transactions.json');
  const usageFile = node.path.join(dataDir, 'monthly_usage.json');
  return { dataDir, subFile, txnFile, usageFile };
}

function ensureDataDir() {
  const node = getNodeModules();
  if (!node) return;
  const { dataDir } = getDataPaths();
  try {
    if (!node.fs.existsSync(dataDir)) {
      node.fs.mkdirSync(dataDir, { recursive: true });
    }
  } catch {}
}

function readJsonFile<T>(filePathOrGetter: string | (() => string), fallback: T): T {
  const node = getNodeModules();
  const filePath = typeof filePathOrGetter === 'function' ? filePathOrGetter() : filePathOrGetter;
  if (!node || !filePath) return fallback;
  try {
    ensureDataDir();
    if (!node.fs.existsSync(filePath)) {
      node.fs.writeFileSync(filePath, JSON.stringify(fallback, null, 2), 'utf-8');
      return fallback;
    }
    const raw = node.fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw);
  } catch (err) {
    console.warn(`[SubscriptionService] Error reading ${filePath}:`, err);
    return fallback;
  }
}

function writeJsonFile<T>(filePathOrGetter: string | (() => string), data: T): void {
  const node = getNodeModules();
  const filePath = typeof filePathOrGetter === 'function' ? filePathOrGetter() : filePathOrGetter;
  if (!node || !filePath) return;
  try {
    ensureDataDir();
    node.fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
  } catch (err) {
    console.warn(`[SubscriptionService] Error writing ${filePath}:`, err);
  }
}

// File paths for resilient fallback persistence
const SUBSCRIPTIONS_FILE = () => getDataPaths().subFile;
const TRANSACTIONS_FILE = () => getDataPaths().txnFile;
const USAGE_FILE = () => getDataPaths().usageFile;

// Helper to get Supabase client (service role if available, anon otherwise)
function getSupabaseClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

  if (serviceKey && url) {
    return createClient(url, serviceKey, { auth: { persistSession: false } });
  }
  if (anonKey && url) {
    return createClient(url, anonKey, { auth: { persistSession: false } });
  }
  return supabase;
}

// ==============================================================================
// SUBSCRIPTION SERVICE
// ==============================================================================

export interface AccountMonthlyUsage {
  accountId: string;
  accountName: string;
  platform: string;
  usedCount: number;
  limit: number;
  remaining: number;
  monthKey: string;
  monthLabel: string;
  periodStart: string;
  periodEnd: string;
  resetsAt: string;
}

export interface MonthlyUsageSummary {
  planId: PlanId;
  monthLabel: string;
  monthKey?: string;
  resetsAt: string;
  totalPostsUsed: number;
  totalPostsLimit: number;
  perAccountLimit: number;
  remainingPosts?: number;
  isLimitReached?: boolean;
  accounts: Record<string, AccountMonthlyUsage>;
}

export interface SubscriptionUsagePostInput {
  id?: string;
  status?: string;
  publishedAt?: string;
  scheduledFor?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface SubscriptionUsageAccountInput {
  id: string;
  displayName?: string;
  username?: string;
  platform?: string;
}

// Strictly isolated in-memory burned post IDs per user: userKey -> monthKey -> Set<postId>
const inMemoryBurnedPostIdsByUser = new Map<string, Map<string, Set<string>>>();
let legacyQuotaPurgedInBrowser = false;

function normalizeQuotaUserKey(userId?: string): string {
  const clean = (userId || '').trim();
  if (!clean || clean === 'default' || clean === 'customer') {
    return '';
  }
  return clean.replace(/[^a-zA-Z0-9_-]/g, '_');
}

function computeClientIntegrityTag(userKey: string, monthKey: string, postIds: string[]): string {
  const raw = `pp_q3_salt_2026|${userKey}|${monthKey}|${postIds.slice().sort().join(',')}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 = (Math.imul(h2 ^ ch, 0x85ebca6b) >>> 0) ^ (h1 >>> 13);
  }
  return `${h1.toString(36)}.${(h2 >>> 0).toString(36)}`;
}

function encodeProtectedLedger(userKey: string, monthKey: string, postIds: string[]): string {
  const uniqueIds = Array.from(new Set(postIds.filter((id) => typeof id === 'string' && id.trim().length > 0)));
  const sig = computeClientIntegrityTag(userKey, monthKey, uniqueIds);
  const json = JSON.stringify({ u: userKey, m: monthKey, p: uniqueIds, s: sig });
  const key = `pp:${userKey}:${monthKey}`;
  const out: number[] = [];
  for (let i = 0; i < json.length; i++) {
    out.push((json.charCodeAt(i) ^ key.charCodeAt(i % key.length)) & 0xff);
  }
  const hex = out.map((b) => b.toString(16).padStart(2, '0')).join('');
  return `encq1:${hex}`;
}

function decodeProtectedLedger(raw: string | null, userKey: string, monthKey: string): string[] {
  if (!raw || !raw.startsWith('encq1:')) return [];
  try {
    const hex = raw.slice('encq1:'.length);
    if (!hex || hex.length % 2 !== 0) return [];
    const key = `pp:${userKey}:${monthKey}`;
    let json = '';
    for (let i = 0; i < hex.length; i += 2) {
      const byteVal = parseInt(hex.slice(i, i + 2), 16);
      const charCode = byteVal ^ key.charCodeAt((i / 2) % key.length);
      json += String.fromCharCode(charCode);
    }
    const parsed = JSON.parse(json) as { u?: string; m?: string; p?: string[]; s?: string };
    if (!parsed || parsed.u !== userKey || parsed.m !== monthKey || !Array.isArray(parsed.p)) {
      return [];
    }
    const expectedSig = computeClientIntegrityTag(userKey, monthKey, parsed.p);
    if (parsed.s !== expectedSig) {
      return [];
    }
    return parsed.p.filter((id) => typeof id === 'string' && id.trim().length > 0);
  } catch {
    return [];
  }
}

function purgeLegacyQuotaStorage(force: boolean = false): void {
  if (typeof window === 'undefined') return;
  if (legacyQuotaPurgedInBrowser && !force) return;
  legacyQuotaPurgedInBrowser = true;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      if (
        k === 'pb_burned_ledger' ||
        (k.startsWith('pb_burned_ledger_') && !k.startsWith('pb_burned_ledger_v3_')) ||
        (k.startsWith('pb_usage_ledger_') && !k.startsWith('pb_usage_ledger_v3_')) ||
        k.startsWith('pb_monthly_quota_floor_')
      ) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      localStorage.removeItem(k);
    }
  } catch {}
}

export const SubscriptionService = {
  /**
   * Clears in-memory burned post ledger caches (for sign-out or user switch).
   */
  clearInMemoryUsage(userId?: string): void {
    const userKey = normalizeQuotaUserKey(userId);
    if (userKey) {
      inMemoryBurnedPostIdsByUser.delete(userKey);
      return;
    }
    inMemoryBurnedPostIdsByUser.clear();
  },

  /**
   * Purges legacy unscoped or v1 quota keys from browser storage so new/existing users
   * never inherit another account's quota state.
   */
  purgeLegacyQuotaStorage(): void {
    purgeLegacyQuotaStorage(true);
  },
  /**
   * Returns list of all defined official PostingTube plans.
   */
  getPlans(): SubscriptionPlan[] {
    return [
      OFFICIAL_PLANS.free,
      OFFICIAL_PLANS.starter,
      OFFICIAL_PLANS.pro,
      OFFICIAL_PLANS.growth,
      OFFICIAL_PLANS.agency,
    ];
  },

  /**
   * Returns a specific plan config by ID.
   */
  getPlan(planId: string): SubscriptionPlan {
    const key = (planId || 'free').toLowerCase() as PlanId;
    return OFFICIAL_PLANS[key] || OFFICIAL_PLANS.free;
  },

  /**
   * Normalizes raw plan ID into an official PlanId.
   */
  normalizePlanId(rawPlanId?: string): PlanId {
    if (!rawPlanId) return 'free';
    const clean = rawPlanId.toLowerCase().trim();
    if (clean === 'starter') return 'starter';
    if (clean === 'pro' || clean === 'creator_pro') return 'pro';
    if (clean === 'growth') return 'growth';
    if (clean === 'agency' || clean === 'agency_scale') return 'agency';
    return 'free';
  },

  /**
   * Retrieves active subscription for a user from Supabase with resilient fallback.
   * If no paid subscription exists, returns the default Free plan.
   */
  async getUserSubscription(userId?: string, email?: string): Promise<CustomerSubscription> {
    const cleanId = (userId || '').replace(/[,()]/g, '').trim();
    const cleanEmail = (email || '').replace(/[,()]/g, '').toLowerCase().trim();

    // 1. Try Supabase subscriptions (by user_id OR user_email), then paid user_profiles
    const client = getSupabaseClient();
    if (client && (cleanId || cleanEmail)) {
      try {
        let query = client.from('subscriptions').select('*');
        if (cleanId && cleanEmail) {
          query = query.or(`user_id.eq.${cleanId},user_id.eq.${cleanEmail},user_email.eq.${cleanEmail}`);
        } else if (cleanId) {
          query = query.eq('user_id', cleanId);
        } else if (cleanEmail) {
          query = query.or(`user_id.eq.${cleanEmail},user_email.eq.${cleanEmail}`);
        }

        const { data, error } = await query
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        const isNotExpired =
          !data?.current_period_end || new Date(data.current_period_end).getTime() > Date.now();

        if (!error && data && data.status === 'active' && isNotExpired) {
          const planId = this.normalizePlanId(data.plan_id);
          const planConfig = OFFICIAL_PLANS[planId];
          const channelsLimit = data.channels_limit || data.channels_count || planConfig.channelsLimit;

          return {
            id: data.id,
            userId: data.user_id,
            userEmail: data.user_email || cleanEmail || undefined,
            planId,
            planName: data.plan_name || `${planConfig.name} Plan`,
            channelsCount: channelsLimit,
            channelsLimit,
            monthlyPostsLimit: planConfig.monthlyPostsLimit,
            pricePerChannel: Number(data.price_per_channel || planConfig.priceInr / planConfig.channelsLimit),
            amount: Number(data.amount ?? planConfig.priceInr),
            currency: (data.currency === 'USD' ? 'USD' : 'INR'),
            billingInterval: data.billing_interval === 'yearly' || data.billing_interval === 'annual' ? 'yearly' : 'monthly',
            status: data.status as SubscriptionStatus,
            provider: data.provider || 'razorpay',
            providerSubscriptionId: data.provider_subscription_id,
            providerPaymentId: data.provider_payment_id,
            providerOrderId: data.provider_order_id,
            customerId: data.customer_id,
            currentPeriodStart: data.current_period_start || data.created_at,
            currentPeriodEnd: data.current_period_end || new Date(Date.now() + 30 * 86400000).toISOString(),
            cancelAtPeriodEnd: Boolean(data.cancel_at_period_end),
            cancelledAt: data.cancelled_at,
            createdAt: data.created_at,
            updatedAt: data.updated_at,
          };
        }

        // Check user_profiles when manually upgraded via Admin or paid profile flag
        let profQuery = client
          .from('user_profiles')
          .select('id, email, plan, billing_cycle, payment_status, created_at, updated_at');
        if (cleanId && cleanEmail) {
          profQuery = profQuery.or(`id.eq.${cleanId},email.eq.${cleanEmail}`);
        } else if (cleanId) {
          profQuery = profQuery.eq('id', cleanId);
        } else if (cleanEmail) {
          profQuery = profQuery.eq('email', cleanEmail);
        }
        const { data: profData, error: profErr } = await profQuery.limit(1).maybeSingle();
        if (
          !profErr &&
          profData &&
          String(profData.payment_status || '').toLowerCase() === 'paid' &&
          profData.plan &&
          String(profData.plan).toLowerCase() !== 'free'
        ) {
          const planId = this.normalizePlanId(profData.plan);
          const planConfig = OFFICIAL_PLANS[planId];
          if (planId !== 'free') {
            const isYearly =
              profData.billing_cycle === 'annual' || profData.billing_cycle === 'yearly';
            return {
              id: `sub_profile_${profData.id}`,
              userId: profData.id,
              userEmail: profData.email || cleanEmail || undefined,
              planId,
              planName: `${planConfig.name} Plan`,
              channelsCount: planConfig.channelsLimit,
              channelsLimit: planConfig.channelsLimit,
              monthlyPostsLimit: planConfig.monthlyPostsLimit,
              pricePerChannel: Math.round(planConfig.priceInr / planConfig.channelsLimit),
              amount: isYearly ? planConfig.yearlyPriceInr : planConfig.priceInr,
              currency: 'INR',
              billingInterval: isYearly ? 'yearly' : 'monthly',
              status: 'active',
              provider: 'manual',
              currentPeriodStart: profData.updated_at || profData.created_at || new Date().toISOString(),
              currentPeriodEnd: new Date(Date.now() + (isYearly ? 365 : 30) * 86400000).toISOString(),
              cancelAtPeriodEnd: false,
              createdAt: profData.created_at || new Date().toISOString(),
              updatedAt: profData.updated_at || new Date().toISOString(),
            };
          }
        }
      } catch (err) {
        console.warn('[SubscriptionService] Supabase query warning:', err);
      }
    }

    // 2. Try JSON persistent file fallback
    const fileSubs = readJsonFile<CustomerSubscription[]>(SUBSCRIPTIONS_FILE, []);
    const foundInFile = fileSubs.find(
      (s) =>
        s.status === 'active' &&
        ((cleanId && s.userId === cleanId) ||
          (cleanEmail && s.userEmail?.toLowerCase() === cleanEmail) ||
          (cleanEmail && s.userId.toLowerCase() === cleanEmail))
    );

    if (foundInFile) {
      const planId = this.normalizePlanId(foundInFile.planId);
      const planConfig = OFFICIAL_PLANS[planId];
      return {
        ...foundInFile,
        planId,
        channelsCount: foundInFile.channelsCount || planConfig.channelsLimit,
        channelsLimit: foundInFile.channelsLimit || planConfig.channelsLimit,
        monthlyPostsLimit: planConfig.monthlyPostsLimit,
      };
    }

    // 3. Default Free Plan
    const now = new Date().toISOString();
    const periodEnd = new Date(Date.now() + 365 * 86400000).toISOString();

    return {
      id: `sub_free_${cleanId || 'default'}`,
      userId: cleanId || cleanEmail || 'guest',
      userEmail: cleanEmail || undefined,
      planId: 'free',
      planName: 'Free Plan',
      channelsCount: OFFICIAL_PLANS.free.channelsLimit,
      channelsLimit: OFFICIAL_PLANS.free.channelsLimit,
      monthlyPostsLimit: OFFICIAL_PLANS.free.monthlyPostsLimit,
      pricePerChannel: 0,
      amount: 0,
      currency: 'INR',
      billingInterval: 'monthly',
      status: 'active',
      provider: 'manual',
      currentPeriodStart: now,
      currentPeriodEnd: periodEnd,
      cancelAtPeriodEnd: false,
      createdAt: now,
      updatedAt: now,
    };
  },

  /**
   * Enforces channel connection limit.
   * Free = 3, Starter = 5, Pro = 10, Growth = 15, Agency = 30.
   */
  async checkCanConnectChannel(
    userId?: string,
    email?: string,
    currentChannelsCount: number = 0
  ): Promise<{
    allowed: boolean;
    reason?: string;
    limit: number;
    current: number;
    planId: PlanId;
  }> {
    const sub = await this.getUserSubscription(userId, email);
    const planConfig = OFFICIAL_PLANS[sub.planId] || OFFICIAL_PLANS.free;
    const limit = sub.channelsLimit || sub.channelsCount || planConfig.channelsLimit;

    if (currentChannelsCount >= limit) {
      return {
        allowed: false,
        reason:
          sub.planId === 'free'
            ? `You have reached the Free plan limit of ${limit} connected channels (${currentChannelsCount}/${limit} connected). Upgrade to Starter (5 channels), Pro (10 channels), Growth (15 channels), or Agency (30 channels) for more channels and unlimited posting.`
            : `You have reached the ${planConfig.name} plan limit of ${limit} connected channels (${currentChannelsCount}/${limit} connected). Upgrade to a higher plan to connect more channels.`,
        limit,
        current: currentChannelsCount,
        planId: sub.planId,
      };
    }

    return {
      allowed: true,
      limit,
      current: currentChannelsCount,
      planId: sub.planId,
    };
  },

  /**
   * Computes the calendar month window for monthly post usage calculation.
   * Automatically resets at 00:00:00 UTC on the 1st of every month.
   */
  getMonthWindow(date: Date = new Date()): {
    start: Date;
    end: Date;
    resetsAt: Date;
    monthKey: string;
    monthLabel: string;
    resetsAtLabel: string;
  } {
    const year = date.getUTCFullYear();
    const month = date.getUTCMonth(); // 0-indexed (0 = Jan, 11 = Dec)
    const start = new Date(Date.UTC(year, month, 1, 0, 0, 0, 0));
    const end = new Date(Date.UTC(year, month + 1, 0, 23, 59, 59, 999));
    const resetsAt = new Date(Date.UTC(year, month + 1, 1, 0, 0, 0, 0));
    const monthKey = `${year}-${String(month + 1).padStart(2, '0')}`;
    const monthLabel = start.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    const resetsAtLabel = resetsAt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
    return { start, end, resetsAt, monthKey, monthLabel, resetsAtLabel };
  },

  /**
   * Permanently burns post quota for a specific authenticated user so that even if
   * the post is deleted from the UI, calendar, or database, that user's post continues
   * to count against their monthly allowance — without ever leaking across users.
   */
  burnPostQuota(postId: string, monthKey: string, userId?: string): void {
    const userKey = normalizeQuotaUserKey(userId);
    if (!postId || !monthKey || !userKey) return;

    let userMonths = inMemoryBurnedPostIdsByUser.get(userKey);
    if (!userMonths) {
      userMonths = new Map<string, Set<string>>();
      inMemoryBurnedPostIdsByUser.set(userKey, userMonths);
    }
    let monthSet = userMonths.get(monthKey);
    if (!monthSet) {
      monthSet = new Set<string>();
      userMonths.set(monthKey, monthSet);
    }
    monthSet.add(postId);

    if (typeof window !== 'undefined') {
      purgeLegacyQuotaStorage();
      try {
        const burnedKey = `pb_burned_ledger_v3_${monthKey}_${userKey}`;
        const list = decodeProtectedLedger(localStorage.getItem(burnedKey), userKey, monthKey);
        if (!list.includes(postId)) {
          list.push(postId);
          localStorage.setItem(burnedKey, encodeProtectedLedger(userKey, monthKey, list));
        }

        // Dispatch event so mounted UI components recompute isolated usage immediately
        window.dispatchEvent(new CustomEvent('pb_usage_updated', { detail: { monthKey, postId, userId: userKey } }));
      } catch (e) {
        console.warn('[UsageLedger] Failed to save burned post to localStorage:', e);
      }
    }
  },

  /**
   * Releases any quota slot tied to a failed or cancelled-before-publish post.
   * Failed posts NEVER consume monthly allowance.
   */
  async releaseFailedPostQuota(params: {
    postId: string;
    userId?: string;
    targetDate?: Date | string;
    monthKey?: string;
  }): Promise<void> {
    const { postId, userId, targetDate } = params;
    const rawUserId = (userId || '').trim();
    const userKey = normalizeQuotaUserKey(rawUserId);
    if (!postId) return;

    const dateObj = targetDate ? new Date(targetDate) : new Date();
    const derivedMonthKey =
      params.monthKey || this.getMonthWindow(isNaN(dateObj.getTime()) ? new Date() : dateObj).monthKey;

    if (userKey) {
      const userMonths = inMemoryBurnedPostIdsByUser.get(userKey);
      if (userMonths) {
        for (const [, set] of userMonths.entries()) {
          set.delete(postId);
        }
      }

      if (typeof window !== 'undefined') {
        purgeLegacyQuotaStorage();
        try {
          for (const keyPrefix of ['pb_burned_ledger_v3_', 'pb_usage_ledger_v3_']) {
            const storageKey = `${keyPrefix}${derivedMonthKey}_${userKey}`;
            const current = decodeProtectedLedger(localStorage.getItem(storageKey), userKey, derivedMonthKey);
            const filtered = current.filter((id) => id !== postId);
            if (filtered.length !== current.length) {
              localStorage.setItem(storageKey, encodeProtectedLedger(userKey, derivedMonthKey, filtered));
            }
          }
          window.dispatchEvent(
            new CustomEvent('pb_usage_updated', { detail: { monthKey: derivedMonthKey, postId, userId: userKey, released: true } })
          );
        } catch (err) {
          console.warn('[UsageLedger] Failed to release failed post from localStorage:', err);
        }
      }
    }

    if (typeof window === 'undefined') {
      try {
        const fs = eval("require('fs')");
        const path = eval("require('path')");
        const filePath = path.join(process.cwd(), 'src', 'data', 'usage_ledger.json');
        if (fs.existsSync(filePath)) {
          const list = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
          if (Array.isArray(list)) {
            let changed = false;
            const next = list.map((item: { postId?: string; actionType?: string; status?: string }) => {
              if (item && item.postId === postId && item.actionType !== 'delete_retained' && item.status !== 'failed') {
                changed = true;
                return { ...item, status: 'failed' };
              }
              return item;
            });
            if (changed) {
              fs.writeFileSync(filePath, JSON.stringify(next, null, 2), 'utf-8');
            }
          }
        }
      } catch (err) {
        console.warn('[UsageLedger] Failed to mark failed post in local usage_ledger.json:', err);
      }
    }

    const client = getSupabaseClient();
    if (client) {
      try {
        await client.rpc('release_failed_post_quota', { p_post_id: postId });
      } catch (err) {
        console.warn('[UsageLedger] Failed to release failed post quota in Supabase:', err);
      }
    }
  },

  /**
   * Cleans up any legacy global quota floor entries. Quota high-water protection
   * is enforced deterministically via per-user burned post IDs and post_usage_ledger.
   */
  updateMonthlyFloor(monthKey: string, count: number, userId?: string): void {
    if (!monthKey || !count || count <= 0) return;
    if (typeof window !== 'undefined') {
      purgeLegacyQuotaStorage();
      const userKey = normalizeQuotaUserKey(userId);
      if (userKey) {
        try {
          localStorage.removeItem(`pb_monthly_quota_floor_${monthKey}_${userKey}`);
        } catch {}
      }
    }
  },

  /**
   * Returns the verified count of burned posts in local/memory ledger for this user.
   */
  getMonthlyFloor(monthKey: string, userId?: string): number {
    if (!monthKey) return 0;
    if (typeof window !== 'undefined') {
      purgeLegacyQuotaStorage();
    }
    return Math.min(FREE_MONTHLY_POST_LIMIT, this.getLocalLedgerPostIds(monthKey, userId).size);
  },

  /**
   * Retrieves unique post IDs from this user's isolated post_usage_ledger cache/file/localStorage.
   * Guarantees deleted committed posts remain counted while strictly excluding failed posts and isolating tenants.
   */
  getLocalLedgerPostIds(monthKey: string, userId?: string): Set<string> {
    const postIds = new Set<string>();
    const rawUserId = (userId || '').trim();
    const userKey = normalizeQuotaUserKey(rawUserId);
    if (!monthKey || !userKey) {
      return postIds;
    }

    // 1. User-partitioned in-memory burned IDs
    const userMonthSet = inMemoryBurnedPostIdsByUser.get(userKey)?.get(monthKey);
    if (userMonthSet) {
      for (const pid of userMonthSet) {
        if (pid) postIds.add(pid);
      }
    }

    // 2. Client-side user-scoped integrity-verified localStorage
    if (typeof window !== 'undefined') {
      purgeLegacyQuotaStorage();
      try {
        const keys = [
          `pb_burned_ledger_v3_${monthKey}_${userKey}`,
          `pb_usage_ledger_v3_${monthKey}_${userKey}`,
        ];

        for (const k of keys) {
          try {
            const list = decodeProtectedLedger(localStorage.getItem(k), userKey, monthKey);
            for (const pid of list) {
              if (pid) postIds.add(pid);
            }
          } catch {}
        }
      } catch {}
      return postIds;
    }

    // 3. Server-side filesystem fallback (strictly scoped to rawUserId & committed status)
    try {
      const fs = eval("require('fs')");
      const path = eval("require('path')");
      const filePath = path.join(process.cwd(), 'src', 'data', 'usage_ledger.json');
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf-8');
        const list = JSON.parse(raw);
        if (Array.isArray(list)) {
          for (const item of list) {
            const itemUserKey = normalizeQuotaUserKey(item?.userId);
            const itemStatus = String(item?.status || 'committed').toLowerCase();
            if (
              item &&
              item.monthKey === monthKey &&
              itemUserKey &&
              itemUserKey === userKey &&
              item.postId &&
              itemStatus !== 'failed' &&
              itemStatus !== 'draft'
            ) {
              postIds.add(item.postId);
            }
          }
        }
      }
    } catch {}
    return postIds;
  },

  /**
   * Backward-compatible helper for per-account ledger check.
   * With shared monthly usage, returns the shared post count for the month for that user.
   */
  getLocalLedgerUsage(accountId: string, monthKey: string, userId?: string): number {
    return this.getLocalLedgerPostIds(monthKey, userId).size;
  },

  /**
   * Records ledger entry for a unique committed scheduled or published post.
   * Consumes exactly 1 slot per post, regardless of how many channels are targeted.
   * Transaction-safe, idempotent, and persists to both Supabase and user-scoped local cache.
   */
  async recordUsageEvent(params: {
    postId: string;
    accountIds?: string[];
    userId?: string;
    workspaceId?: string;
    actionType: 'schedule' | 'publish';
    targetDate?: Date | string;
    idempotencyKey?: string;
  }): Promise<void> {
    const { postId, accountIds = [], userId, workspaceId, actionType, targetDate, idempotencyKey } = params;
    const rawUserId = (userId || '').trim();
    const userKey = normalizeQuotaUserKey(rawUserId);
    if (!postId || !userKey) return;

    const dateObj = targetDate ? new Date(targetDate) : new Date();
    const { monthKey } = this.getMonthWindow(isNaN(dateObj.getTime()) ? new Date() : dateObj);
    const key = idempotencyKey || `ledger_${monthKey}_${userKey}_${postId}`;

    // 1. Immediately burn and save to user-scoped integrity-verified client localStorage if in browser
    if (typeof window !== 'undefined') {
      this.burnPostQuota(postId, monthKey, rawUserId);
      try {
        const ledgerKey = `pb_usage_ledger_v3_${monthKey}_${userKey}`;
        const list = decodeProtectedLedger(localStorage.getItem(ledgerKey), userKey, monthKey);
        if (!list.includes(postId)) {
          list.push(postId);
          localStorage.setItem(ledgerKey, encodeProtectedLedger(userKey, monthKey, list));
        }
      } catch (err) {
        console.warn('[UsageLedger] Failed to save usage event to localStorage:', err);
      }
    }

    // 2. Write to local JSON file for instant access (server-side only, strictly user-attributed)
    if (typeof window === 'undefined') {
      try {
        const fs = eval("require('fs')");
        const path = eval("require('path')");
        const dirPath = path.join(process.cwd(), 'src', 'data');
        if (!fs.existsSync(dirPath)) {
          fs.mkdirSync(dirPath, { recursive: true });
        }
        const filePath = path.join(dirPath, 'usage_ledger.json');
        let current: Array<{ postId?: string; monthKey?: string; userId?: string; status?: string; actionType?: string; [k: string]: unknown }> = [];
        if (fs.existsSync(filePath)) {
          try {
            current = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
            if (!Array.isArray(current)) current = [];
          } catch {}
        }

        const existingIdx = current.findIndex(
          (item) => item.postId === postId && item.monthKey === monthKey && item.userId === rawUserId
        );
        if (existingIdx >= 0) {
          if (current[existingIdx].status !== 'committed') {
            current[existingIdx] = { ...current[existingIdx], status: 'committed', actionType };
            fs.writeFileSync(filePath, JSON.stringify(current, null, 2), 'utf-8');
          }
        } else {
          current.push({
            id: `ledger_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
            postId,
            accountId: accountIds[0] || 'shared',
            userId: rawUserId,
            workspaceId: workspaceId || null,
            monthKey,
            actionType,
            status: 'committed',
            idempotencyKey: key,
            createdAt: new Date().toISOString(),
          });
          fs.writeFileSync(filePath, JSON.stringify(current, null, 2), 'utf-8');
        }
      } catch (e) {
        console.warn('[UsageLedger] Failed to write local ledger:', e);
      }
    }

    // 3. Persist to Supabase public.post_usage_ledger via RPC or upsert
    const client = getSupabaseClient();
    if (client) {
      try {
        const { error: rpcErr } = await client.rpc('check_and_reserve_monthly_usage', {
          p_user_id: rawUserId,
          p_workspace_id: workspaceId || null,
          p_post_id: postId,
          p_month_key: monthKey,
          p_action_type: actionType,
          p_idempotency_key: key,
        });

        if (rpcErr) {
          // Fallback direct upsert
          await client.from('post_usage_ledger').upsert(
            [
              {
                post_id: postId,
                account_id: accountIds[0] || 'shared',
                user_id: rawUserId,
                workspace_id: workspaceId || null,
                month_key: monthKey,
                action_type: actionType,
                status: 'committed',
                idempotency_key: key,
              },
            ],
            { onConflict: 'post_id,account_id', ignoreDuplicates: true }
          );
        }
      } catch (err) {
        console.warn('[UsageLedger] Failed to upsert to Supabase post_usage_ledger:', err);
      }
    }
  },

  /**
   * Calculates monthly post usage.
   * Official Free plan rule:
   * - Maximum 3 connected social accounts.
   * - Exactly 10 successful or scheduled posts per calendar month in total, shared across all connected accounts.
   * - Failed posts and drafts NEVER consume monthly quota.
   * - 1 multi-platform post counts as ONE post towards the 10-post allowance.
   * - Deleting a scheduled or published post NEVER restores allowance (ledger preserved).
   * - Editing an existing scheduled post does not consume another slot.
   * - Retrying a failed post reserves/consumes a slot only while active/successful.
   * - Paid plans (Starter, Pro, Growth, Agency): Unlimited posts.
   */
  calculateMonthlyUsage(
    posts: SubscriptionUsagePostInput[],
    accounts: SubscriptionUsageAccountInput[],
    planId: PlanId,
    options?: {
      targetDate?: Date;
      excludePostId?: string;
      userId?: string;
      ledgerPostIds?: Set<string>;
    }
  ): MonthlyUsageSummary {
    const { start, end, resetsAt, monthKey, monthLabel } = this.getMonthWindow(options?.targetDate || new Date());
    const isPaid = planId !== 'free';
    const totalMaxPosts = isPaid ? -1 : FREE_MONTHLY_POST_LIMIT; // Strictly 10 shared posts for Free plan

    // Track live failed/draft post IDs so failed posts never burn monthly quota
    const failedOrDraftPostIds = new Set<string>();
    for (const p of posts || []) {
      if (p?.id && (p.status === 'failed' || p.status === 'draft')) {
        failedOrDraftPostIds.add(p.id);
      }
    }

    // Filter valid committed posts for this calendar month window
    const countedPosts = (posts || []).filter((p) => {
      if (!p) return false;
      if (options?.excludePostId && p.id === options.excludePostId) return false;
      // Only count active committed posts: scheduled, published, partially_published, or publishing
      if (p.status !== 'scheduled' && p.status !== 'published' && p.status !== 'partially_published' && p.status !== 'publishing') {
        return false;
      }

      const ts = p.publishedAt || p.scheduledFor || p.createdAt || p.updatedAt;
      if (!ts) return false;
      const postDate = new Date(ts);
      if (isNaN(postDate.getTime())) return false;

      return postDate >= start && postDate <= end;
    });

    // Compute distinct post IDs from both live committed posts and committed ledger (excluding failed posts)
    const uniquePostIds = new Set<string>();
    for (const p of countedPosts) {
      if (p.id) uniquePostIds.add(p.id);
    }

    // Add unique posts from caller's committed ledgerPostIds (e.g. from Supabase)
    if (options?.ledgerPostIds) {
      for (const pid of options.ledgerPostIds) {
        if (options?.excludePostId && pid === options.excludePostId) continue;
        if (failedOrDraftPostIds.has(pid)) continue;
        uniquePostIds.add(pid);
      }
    }

    // Add unique posts from local ledger cache for this specific user only
    // (guarantees deleting published/scheduled posts NEVER restores allowance, while failed posts never burn quota)
    const localLedgerIds = this.getLocalLedgerPostIds(monthKey, options?.userId);
    for (const pid of localLedgerIds) {
      if (options?.excludePostId && pid === options.excludePostId) continue;
      if (failedOrDraftPostIds.has(pid)) continue;
      uniquePostIds.add(pid);
    }

    const calculatedCount = uniquePostIds.size;
    // Free plan is strictly capped at 10 posts
    const totalPostsUsed = isPaid ? calculatedCount : Math.min(FREE_MONTHLY_POST_LIMIT, Math.max(0, calculatedCount));

    const remainingPosts = isPaid ? 999999 : Math.max(0, totalMaxPosts - totalPostsUsed);
    const isLimitReached = isPaid ? false : totalPostsUsed >= totalMaxPosts;

    const accountUsageMap: Record<string, AccountMonthlyUsage> = {};
    for (const acc of accounts || []) {
      const accId = acc.id;
      // Per-account stats represent the shared 10-post quota
      accountUsageMap[accId] = {
        accountId: accId,
        accountName: acc.displayName || acc.username || 'Channel',
        platform: acc.platform || 'social',
        usedCount: totalPostsUsed,
        limit: isPaid ? -1 : FREE_MONTHLY_POST_LIMIT,
        remaining: remainingPosts,
        monthKey,
        monthLabel,
        periodStart: start.toISOString(),
        periodEnd: end.toISOString(),
        resetsAt: resetsAt.toISOString(),
      };
    }

    return {
      planId,
      monthLabel,
      monthKey,
      resetsAt: resetsAt.toISOString(),
      totalPostsUsed,
      totalPostsLimit: totalMaxPosts,
      perAccountLimit: isPaid ? -1 : FREE_MONTHLY_POST_LIMIT,
      remainingPosts,
      isLimitReached,
      accounts: accountUsageMap,
    };
  },

  /**
   * Enforces plan limits on scheduling and publishing:
   * Free plan:
   * - Exactly 10 successful or scheduled posts per calendar month in total, shared across all connected accounts.
   * - Failed posts do not consume monthly allowance.
   * Paid plans (Starter, Pro, Growth, Agency): Unlimited posts.
   */
  async checkCanPublishOrSchedulePosts(params: {
    userId?: string;
    email?: string;
    targetAccountIds: string[];
    existingPosts: SubscriptionUsagePostInput[];
    accounts?: SubscriptionUsageAccountInput[];
    excludePostId?: string;
    scheduledFor?: string;
    ledgerPostIds?: Set<string>;
  }): Promise<{
    allowed: boolean;
    reason?: string;
    blockedAccounts: { id: string; name: string; platform: string; count: number; limit: number }[];
    allowedAccountIds: string[];
    usageSummary: MonthlyUsageSummary;
    planId: PlanId;
  }> {
    const { userId, email, targetAccountIds, existingPosts, accounts = [], excludePostId, scheduledFor, ledgerPostIds } = params;
    const sub = await this.getUserSubscription(userId, email);

    const targetDate = scheduledFor ? new Date(scheduledFor) : new Date();
    const usageSummary = this.calculateMonthlyUsage(existingPosts, accounts, sub.planId, {
      targetDate: isNaN(targetDate.getTime()) ? new Date() : targetDate,
      excludePostId,
      userId,
      ledgerPostIds,
    });

    // All paid subscribers have unlimited publishing & scheduling
    if (sub.planId !== 'free') {
      return {
        allowed: true,
        blockedAccounts: [],
        allowedAccountIds: targetAccountIds,
        usageSummary,
        planId: sub.planId,
      };
    }

    const resetsDate = new Date(usageSummary.resetsAt).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });

    // Check shared 10 posts limit for Free plan
    const totalLimit = FREE_MONTHLY_POST_LIMIT;
    const currentTotalUsed = usageSummary.totalPostsUsed;

    if (currentTotalUsed >= totalLimit) {
      const blockedList = targetAccountIds.map((chId) => {
        const acc = accounts.find((a) => a.id === chId);
        return {
          id: chId,
          name: acc?.displayName || acc?.username || 'Channel',
          platform: acc?.platform || 'social',
          count: currentTotalUsed,
          limit: totalLimit,
        };
      });

      return {
        allowed: false,
        reason: `You have reached the Free plan monthly limit of ${totalLimit} successful or scheduled posts (${currentTotalUsed}/${totalLimit} used this month across all 3 channels; failed posts are excluded). Usage resets on ${resetsDate}. Upgrade to Starter, Pro, Growth, or Agency for unlimited posts.`,
        blockedAccounts: blockedList,
        allowedAccountIds: [],
        usageSummary,
        planId: 'free',
      };
    }

    return {
      allowed: true,
      blockedAccounts: [],
      allowedAccountIds: targetAccountIds,
      usageSummary,
      planId: 'free',
    };
  },

  /**
   * Backward-compatible checkCanSchedulePosts wrapper.
   */
  async checkCanSchedulePosts(
    userId: string | undefined,
    email: string | undefined,
    targetChannelIds: string[],
    existingPosts: SubscriptionUsagePostInput[],
    accounts: SubscriptionUsageAccountInput[] = []
  ): Promise<{
    allowed: boolean;
    reason?: string;
    blockedChannelId?: string;
    channelUsage: Record<string, { scheduledCount: number; limit: number }>;
    planId: PlanId;
  }> {
    const res = await this.checkCanPublishOrSchedulePosts({
      userId,
      email,
      targetAccountIds: targetChannelIds,
      existingPosts,
      accounts,
    });

    const channelUsage: Record<string, { scheduledCount: number; limit: number }> = {};
    for (const chId of targetChannelIds) {
      const u = res.usageSummary.accounts[chId];
      channelUsage[chId] = {
        scheduledCount: u?.usedCount || res.usageSummary.totalPostsUsed,
        limit: u?.limit || OFFICIAL_PLANS.free.monthlyPostsLimit,
      };
    }

    return {
      allowed: res.allowed,
      reason: res.reason,
      blockedChannelId: res.blockedAccounts[0]?.id,
      channelUsage,
      planId: res.planId,
    };
  },

  /**
   * Activates or updates a verified paid subscription (Starter, Pro, Growth, Agency).
   * Updates Supabase subscriptions, user_profiles, and local JSON backup store.
   */
  async activateSubscription(params: {
    userId: string;
    userEmail?: string;
    planId: PlanId;
    provider: 'razorpay' | 'stripe';
    providerPaymentId: string;
    providerOrderId?: string;
    providerSubscriptionId?: string;
    customerId?: string;
    amount?: number;
    currency?: 'INR' | 'USD';
    billingInterval?: 'monthly' | 'yearly';
  }): Promise<CustomerSubscription> {
    const {
      userId,
      userEmail,
      planId: requestedPlanId,
      provider,
      providerPaymentId,
      providerOrderId,
      providerSubscriptionId,
      customerId,
      amount: customAmount,
      currency = 'INR',
      billingInterval = 'monthly',
    } = params;

    const planId = this.normalizePlanId(requestedPlanId === 'free' ? 'pro' : requestedPlanId);
    const planConfig = OFFICIAL_PLANS[planId];
    const isYearly = billingInterval === 'yearly';
    const isUsd = currency === 'USD';
    const defaultAmount = isYearly
      ? (isUsd ? planConfig.yearlyPriceUsd : planConfig.yearlyPriceInr)
      : (isUsd ? planConfig.priceUsd : planConfig.priceInr);
    const finalAmount = customAmount !== undefined ? customAmount : defaultAmount;
    const now = new Date().toISOString();
    const periodDurationMs = isYearly ? 365 * 86400000 : 30 * 86400000;
    const periodEnd = new Date(Date.now() + periodDurationMs).toISOString();

    const subId = `sub_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const newSub: CustomerSubscription = {
      id: subId,
      userId,
      userEmail: userEmail?.toLowerCase(),
      planId,
      planName: `${planConfig.name} Plan`,
      channelsCount: planConfig.channelsLimit,
      channelsLimit: planConfig.channelsLimit,
      monthlyPostsLimit: planConfig.monthlyPostsLimit,
      pricePerChannel: Math.round(finalAmount / planConfig.channelsLimit),
      amount: finalAmount,
      currency,
      billingInterval,
      status: 'active',
      provider,
      providerPaymentId,
      providerOrderId,
      providerSubscriptionId,
      customerId,
      currentPeriodStart: now,
      currentPeriodEnd: periodEnd,
      cancelAtPeriodEnd: false,
      createdAt: now,
      updatedAt: now,
    };

    // 1. Persist to local JSON file
    const fileSubs = readJsonFile<CustomerSubscription[]>(SUBSCRIPTIONS_FILE, []);
    const updatedSubs = [newSub, ...fileSubs.filter((s) => s.userId !== userId && (!userEmail || s.userEmail !== userEmail.toLowerCase()))];
    writeJsonFile(SUBSCRIPTIONS_FILE, updatedSubs);

    // 2. Persist to Supabase subscriptions table + user_profiles
    const client = getSupabaseClient();
    if (client) {
      try {
        // Ensure user_profiles row exists to satisfy subscriptions_user_id_fkey when paying immediately after signup
        if (userId && userId !== 'customer') {
          const { error: ensureProfErr } = await client.from('user_profiles').upsert(
            {
              id: userId,
              email: userEmail?.toLowerCase() || `${userId}@customer.planposter.com`,
              full_name: userEmail ? userEmail.split('@')[0] : 'Customer',
              organization_name: 'My organization',
              role: 'customer',
              status: 'active',
              plan: planId,
              billing_cycle: isYearly ? 'annual' : 'monthly',
              payment_status: 'paid',
              created_at: now,
              updated_at: now,
            },
            { onConflict: 'id', ignoreDuplicates: true }
          );
          if (ensureProfErr) {
            console.warn('[SubscriptionService] Ensure user_profiles notice:', ensureProfErr.message);
          }
        }

        // Deactivate any previous active subscriptions so resolve_active_plan_limits always sees latest purchase
        if (userId && userId !== 'customer') {
          await client
            .from('subscriptions')
            .update({ status: 'cancelled', updated_at: now })
            .eq('user_id', userId)
            .eq('status', 'active');
        }

        const { error: subErr } = await client.from('subscriptions').upsert(
          {
            id: subId,
            user_id: userId,
            user_email: userEmail?.toLowerCase() || null,
            plan_id: planId,
            plan_name: newSub.planName,
            channels_count: planConfig.channelsLimit,
            channels_limit: planConfig.channelsLimit,
            monthly_posts_limit: planConfig.monthlyPostsLimit,
            price_per_channel: Math.round(finalAmount / planConfig.channelsLimit),
            amount: finalAmount,
            currency,
            billing_interval: billingInterval,
            status: 'active',
            provider,
            provider_payment_id: providerPaymentId,
            provider_order_id: providerOrderId || null,
            provider_subscription_id: providerSubscriptionId || null,
            customer_id: customerId || null,
            current_period_start: now,
            current_period_end: periodEnd,
            cancel_at_period_end: false,
            created_at: now,
            updated_at: now,
          },
          { onConflict: 'id' }
        );
        if (subErr) {
          console.error('[SubscriptionService] Supabase subscription upsert error:', subErr.message, subErr.details);
        }

        // Update user_profiles plan
        if (userId || userEmail) {
          const profileQuery = client.from('user_profiles');
          const updatePayload = {
            plan: planId,
            billing_cycle: isYearly ? 'annual' : 'monthly',
            payment_status: 'paid',
            updated_at: now,
          };
          if (userId && userId !== 'customer') {
            const { error: updErr } = await profileQuery.update(updatePayload).eq('id', userId);
            if (updErr) console.warn('[SubscriptionService] user_profiles update notice:', updErr.message);
          } else if (userEmail) {
            const { error: updErr } = await profileQuery.update(updatePayload).eq('email', userEmail.toLowerCase());
            if (updErr) console.warn('[SubscriptionService] user_profiles email update notice:', updErr.message);
          }
        }
      } catch (err) {
        console.warn('[SubscriptionService] Supabase subscription upsert warning:', err);
      }
    }

    return newSub;
  },

  /**
   * Backwards-compatible alias for activateSubscription.
   */
  async activateProSubscription(params: {
    userId: string;
    userEmail?: string;
    channelsCount?: number;
    planId?: PlanId;
    currency?: 'INR' | 'USD';
    provider: 'razorpay' | 'stripe';
    providerPaymentId: string;
    providerOrderId?: string;
    providerSubscriptionId?: string;
    amount: number;
    billingInterval?: 'monthly' | 'yearly';
  }): Promise<CustomerSubscription> {
    const planId = params.planId || 'pro';
    return this.activateSubscription({
      userId: params.userId,
      userEmail: params.userEmail,
      planId,
      provider: params.provider,
      providerPaymentId: params.providerPaymentId,
      providerOrderId: params.providerOrderId,
      providerSubscriptionId: params.providerSubscriptionId,
      amount: params.amount,
      currency: params.currency || 'INR',
    });
  },

  /**
   * Records a verified payment transaction.
   */
  async recordTransaction(txn: Omit<PaymentTransaction, 'id' | 'createdAt'>): Promise<PaymentTransaction> {
    const id = `txn_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const fullTxn: PaymentTransaction = {
      ...txn,
      id,
      createdAt: new Date().toISOString(),
    };

    // 1. File persistence
    const fileTxns = readJsonFile<PaymentTransaction[]>(TRANSACTIONS_FILE, []);
    writeJsonFile(TRANSACTIONS_FILE, [fullTxn, ...fileTxns]);

    // 2. Supabase persistence
    const client = getSupabaseClient();
    if (client) {
      try {
        const { error: txnErr } = await client.from('payment_transactions').insert({
          id,
          user_id: txn.userId,
          user_email: txn.userEmail?.toLowerCase() || null,
          subscription_id: txn.subscriptionId || null,
          plan_id: txn.planId || null,
          amount: txn.amount,
          currency: txn.currency,
          provider: txn.provider,
          provider_payment_id: txn.providerPaymentId,
          provider_order_id: txn.providerOrderId || null,
          status: txn.status,
          payment_method: txn.paymentMethod || 'card',
          receipt_url: txn.receiptUrl || null,
          created_at: fullTxn.createdAt,
        });
        if (txnErr) {
          console.warn('[SubscriptionService] Supabase txn insert notice:', txnErr.message);
        }
      } catch (err) {
        console.warn('[SubscriptionService] Supabase txn insert warning:', err);
      }
    }

    return fullTxn;
  },

  /**
   * Cancels a subscription safely: preserves existing connected accounts,
   * sets status to 'cancelled'.
   */
  async cancelSubscription(userId: string, email?: string): Promise<{ success: boolean; message: string }> {
    const cleanId = userId.trim();
    const cleanEmail = (email || '').toLowerCase().trim();
    const now = new Date().toISOString();

    // 1. File store
    const fileSubs = readJsonFile<CustomerSubscription[]>(SUBSCRIPTIONS_FILE, []);
    let found = false;
    for (const s of fileSubs) {
      if ((cleanId && s.userId === cleanId) || (cleanEmail && s.userEmail === cleanEmail)) {
        s.status = 'cancelled';
        s.cancelledAt = now;
        s.updatedAt = now;
        found = true;
      }
    }
    if (found) {
      writeJsonFile(SUBSCRIPTIONS_FILE, fileSubs);
    }

    // 2. Supabase
    const client = getSupabaseClient();
    if (client) {
      try {
        let q = client.from('subscriptions').update({
          status: 'cancelled',
          cancelled_at: now,
          updated_at: now,
        });
        if (cleanId) q = q.eq('user_id', cleanId);
        else if (cleanEmail) q = q.eq('user_id', cleanEmail);
        await q;

        // Reset user_profile to free
        if (cleanId) {
          await client.from('user_profiles').update({ plan: 'free', payment_status: 'cancelled' }).eq('id', cleanId);
        }
      } catch (err) {
        console.warn('[SubscriptionService] Error cancelling in Supabase:', err);
      }
    }

    return {
      success: true,
      message: 'Your subscription has been cancelled. All connected social accounts and scheduled posts are fully preserved.',
    };
  },

  /**
   * Retrieves payment transaction history for a user.
   */
  async getUserTransactions(userId: string, email?: string): Promise<PaymentTransaction[]> {
    const cleanId = userId.trim();
    const cleanEmail = (email || '').toLowerCase().trim();

    // 1. Supabase
    const client = getSupabaseClient();
    if (client && (cleanId || cleanEmail)) {
      try {
        let q = client.from('payment_transactions').select('*');
        if (cleanId && cleanEmail) {
          q = q.or(`user_id.eq.${cleanId},user_id.eq.${cleanEmail}`);
        } else if (cleanId) {
          q = q.eq('user_id', cleanId);
        } else if (cleanEmail) {
          q = q.eq('user_id', cleanEmail);
        }
        const { data, error } = await q.order('created_at', { ascending: false });
        if (!error && data && data.length > 0) {
          return data.map((d) => ({
            id: d.id,
            userId: d.user_id,
            subscriptionId: d.subscription_id,
            planId: d.plan_id,
            amount: Number(d.amount),
            currency: d.currency || 'INR',
            provider: d.provider,
            providerPaymentId: d.provider_payment_id,
            providerOrderId: d.provider_order_id,
            status: d.status,
            paymentMethod: d.payment_method,
            receiptUrl: d.receipt_url,
            createdAt: d.created_at,
          }));
        }
      } catch {}
    }

    // 2. File fallback
    const fileTxns = readJsonFile<PaymentTransaction[]>(TRANSACTIONS_FILE, []);
    return fileTxns.filter(
      (t) =>
        (cleanId && t.userId === cleanId) ||
        (cleanEmail && t.userEmail?.toLowerCase() === cleanEmail) ||
        (cleanEmail && t.userId.toLowerCase() === cleanEmail)
    );
  },

  /**
   * Aggregates billing & subscription statistics for Owner Admin Dashboard.
   */
  async getAdminBillingStats(): Promise<{
    freeUsersCount: number;
    paidSubscribersCount: number;
    activeSubscriptionsCount: number;
    cancelledSubscriptionsCount: number;
    mrrInr: number;
    totalRevenueInr: number;
    arpuInr: number;
    planBreakdown: Record<PlanId, number>;
    paymentStats: { successful: number; failed: number };
    recentTransactions: PaymentTransaction[];
  }> {
    let subs = readJsonFile<CustomerSubscription[]>(SUBSCRIPTIONS_FILE, []);
    let txns = readJsonFile<PaymentTransaction[]>(TRANSACTIONS_FILE, []);

    // Try live Supabase data
    const client = getSupabaseClient();
    if (client) {
      try {
        const [{ data: sData }, { data: tData }] = await Promise.all([
          client.from('subscriptions').select('*').order('created_at', { ascending: false }),
          client.from('payment_transactions').select('*').order('created_at', { ascending: false }),
        ]);
        if (sData && sData.length > 0) {
          subs = (sData as Array<Record<string, unknown>>).map((d) => ({
            id: String(d.id || ''),
            userId: String(d.user_id || ''),
            planId: (String(d.plan_id || 'free')) as PlanId,
            planName: String(d.plan_name || 'Plan'),
            channelsCount: Number(d.channels_limit || d.channels_count || 3),
            amount: Number(d.amount || 0),
            currency: String(d.currency || 'INR') as CustomerSubscription['currency'],
            billingInterval: (d.billing_interval === 'yearly' || d.billing_interval === 'annual' ? 'yearly' : 'monthly'),
            status: String(d.status || 'active') as SubscriptionStatus,
            provider: String(d.provider || 'razorpay') as CustomerSubscription['provider'],
            currentPeriodStart: String(d.current_period_start || ''),
            currentPeriodEnd: String(d.current_period_end || ''),
            createdAt: String(d.created_at || ''),
            updatedAt: String(d.updated_at || ''),
          }));
        }
        if (tData && tData.length > 0) {
          txns = (tData as Array<Record<string, unknown>>).map((d) => ({
            id: String(d.id || ''),
            userId: String(d.user_id || ''),
            subscriptionId: d.subscription_id ? String(d.subscription_id) : undefined,
            planId: d.plan_id ? (String(d.plan_id) as PlanId) : undefined,
            amount: Number(d.amount || 0),
            currency: String(d.currency || 'INR') as PaymentTransaction['currency'],
            provider: String(d.provider || 'razorpay') as PaymentTransaction['provider'],
            providerPaymentId: String(d.provider_payment_id || ''),
            providerOrderId: d.provider_order_id ? String(d.provider_order_id) : undefined,
            status: String(d.status || 'succeeded') as PaymentTransaction['status'],
            paymentMethod: d.payment_method ? String(d.payment_method) : undefined,
            receiptUrl: d.receipt_url ? String(d.receipt_url) : undefined,
            createdAt: String(d.created_at || ''),
          }));
        }
      } catch (err) {
        console.warn('[SubscriptionService] Supabase stats query warning:', err);
      }
    }

    let mrrInr = 0;
    let paidCount = 0;
    let cancelledCount = 0;
    const planBreakdown: Record<PlanId, number> = {
      free: 0,
      starter: 0,
      pro: 0,
      growth: 0,
      agency: 0,
    };

    for (const s of subs) {
      const pid = this.normalizePlanId(s.planId);
      if (s.status === 'active') {
        if (pid !== 'free') {
          paidCount++;
          mrrInr += s.amount || OFFICIAL_PLANS[pid].priceInr;
        }
        planBreakdown[pid] = (planBreakdown[pid] || 0) + 1;
      } else if (s.status === 'cancelled') {
        cancelledCount++;
      }
    }

    let totalRevenueInr = 0;
    let successCount = 0;
    let failCount = 0;

    for (const t of txns) {
      if (t.status === 'succeeded') {
        successCount++;
        totalRevenueInr += Number(t.amount || 0);
      } else if (t.status === 'failed') {
        failCount++;
      }
    }

    const freeCount = Math.max(1, (planBreakdown.free || 0));
    const arpu = paidCount > 0 ? Math.round(mrrInr / paidCount) : 0;

    return {
      freeUsersCount: freeCount,
      paidSubscribersCount: paidCount,
      activeSubscriptionsCount: paidCount,
      cancelledSubscriptionsCount: cancelledCount,
      mrrInr: Math.round(mrrInr),
      totalRevenueInr: Math.round(totalRevenueInr),
      arpuInr: arpu,
      planBreakdown,
      paymentStats: { successful: successCount, failed: failCount },
      recentTransactions: txns.slice(0, 20),
    };
  },
};
