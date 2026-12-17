import { NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { isOwnerEmail } from '@/lib/admin/auth';
import {
  InternalDispatchPayload,
  signQuotaPayload,
  verifyInternalDispatchToken,
} from '@/lib/encryption';
import { FREE_MONTHLY_POST_LIMIT } from '@/lib/pricing-config';
import { SubscriptionService } from '@/lib/subscription';

export const INTERNAL_DISPATCH_HEADER = 'x-planposter-internal';
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface AuthenticatedRequestContext {
  ok: true;
  isInternal: boolean;
  isOwner: boolean;
  userId: string | null;
  email: string | null;
  internalPayload?: InternalDispatchPayload;
}

export interface AuthFailureContext {
  ok: false;
  status: 401 | 403 | 500;
  error: string;
}

/**
 * Server-side Supabase client helper.
 * Uses service role when configured, otherwise anon client under Postgres SECURITY DEFINER triggers/RPCs.
 */
export function getServerSupabaseClient(jwt?: string) {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
  const key = serviceKey || anonKey;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false },
    global: !serviceKey && jwt ? { headers: { Authorization: `Bearer ${jwt}` } } : undefined,
  });
}

export function isVerifiedOwnerEmail(email?: string | null): boolean {
  return isOwnerEmail(email);
}

/**
 * Authenticate an incoming API request using either:
 * 1) Valid HMAC-signed internal dispatch token (from serverPublisher/cron)
 * 2) Verified Supabase Auth Bearer JWT (from authenticated dashboard sessions)
 */
export async function authenticateApiRequest(
  req: NextRequest
): Promise<AuthenticatedRequestContext | AuthFailureContext> {
  const internalToken = req.headers.get(INTERNAL_DISPATCH_HEADER);
  if (internalToken) {
    const payload = verifyInternalDispatchToken(internalToken);
    if (!payload) {
      return { ok: false, status: 401, error: 'Invalid or expired internal dispatch signature.' };
    }
    return {
      ok: true,
      isInternal: true,
      isOwner: true,
      userId: payload.userId || null,
      email: null,
      internalPayload: payload,
    };
  }

  const authHeader = req.headers.get('authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const jwt = match?.[1]?.trim();

  if (!jwt) {
    return {
      ok: false,
      status: 401,
      error: 'Authentication required. Please sign in to perform this action.',
    };
  }

  const client = getServerSupabaseClient();
  if (!client) {
    return { ok: false, status: 500, error: 'Supabase client is not configured on the server.' };
  }

  try {
    const { data, error } = await client.auth.getUser(jwt);
    if (error || !data?.user?.id) {
      return {
        ok: false,
        status: 401,
        error: 'Session expired or invalid authentication token. Please sign in again.',
      };
    }

    const email = data.user.email || null;
    return {
      ok: true,
      isInternal: false,
      isOwner: isVerifiedOwnerEmail(email),
      userId: data.user.id,
      email,
    };
  } catch {
    return {
      ok: false,
      status: 401,
      error: 'Unable to verify authentication session.',
    };
  }
}

/**
 * Verify that the authenticated caller is permitted to read/mutate the target workspace.
 */
export async function resolveAndAuthorizeWorkspace(
  auth: AuthenticatedRequestContext,
  requestedWorkspaceId?: string | null
): Promise<{ ok: true; workspaceId: string | null; ownerUserId: string | null } | { ok: false; status: 403; error: string }> {
  const cleanWs =
    requestedWorkspaceId && UUID_REGEX.test(requestedWorkspaceId.trim())
      ? requestedWorkspaceId.trim()
      : null;

  const client = getServerSupabaseClient();

  if (auth.isInternal) {
    if (cleanWs && client) {
      const { data: ws } = await client
        .from('workspaces')
        .select('id, user_id')
        .eq('id', cleanWs)
        .maybeSingle();
      return {
        ok: true,
        workspaceId: cleanWs,
        ownerUserId: ws?.user_id || auth.userId,
      };
    }
    return { ok: true, workspaceId: cleanWs, ownerUserId: auth.userId };
  }

  if (!auth.userId || !client) {
    return { ok: false, status: 403, error: 'Unauthorized workspace access.' };
  }

  if (cleanWs) {
    const { data: ws } = await client
      .from('workspaces')
      .select('id, user_id')
      .eq('id', cleanWs)
      .maybeSingle();

    if (!ws || ws.user_id !== auth.userId) {
      return { ok: false, status: 403, error: 'Workspace ownership verification failed.' };
    }

    return { ok: true, workspaceId: ws.id, ownerUserId: ws.user_id };
  }

  // No workspace passed: resolve caller's own primary workspace
  const { data: ownedWs } = await client
    .from('workspaces')
    .select('id, user_id')
    .eq('user_id', auth.userId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (ownedWs?.id) {
    return { ok: true, workspaceId: ownedWs.id, ownerUserId: auth.userId };
  }

  // Provision an isolated personal workspace if the user does not have one yet
  if (UUID_REGEX.test(auth.userId)) {
    const newWsId = crypto.randomUUID();
    const { data: createdWs } = await client
      .from('workspaces')
      .insert({
        id: newWsId,
        user_id: auth.userId,
        name: 'Personal Workspace',
        slug: `ws-${auth.userId.slice(0, 8)}-${crypto.randomUUID().slice(0, 4)}`,
        role: 'owner',
        created_at: new Date().toISOString(),
      })
      .select('id')
      .maybeSingle();

    if (createdWs?.id) {
      return { ok: true, workspaceId: createdWs.id, ownerUserId: auth.userId };
    }
  }

  return { ok: true, workspaceId: null, ownerUserId: auth.userId };
}

export interface QuotaReservationResult {
  allowed: boolean;
  status: number;
  planId: string;
  usedCount: number;
  limit: number;
  remaining: number;
  monthKey: string;
  postId: string;
  reason?: string;
  signature: string;
  issuedAt: number;
}

/**
 * Atomically enforces & reserves a monthly quota slot inside PostgreSQL
 * via check_and_reserve_monthly_usage (advisory-lock serialized).
 * Failed posts are automatically excluded by Postgres & released on failure.
 */
export async function enforceServerPublishQuota(params: {
  ownerUserId?: string | null;
  email?: string | null;
  workspaceId?: string | null;
  postId?: string | null;
  actionType?: 'schedule' | 'publish';
  targetDate?: string | Date | null;
}): Promise<QuotaReservationResult> {
  const client = getServerSupabaseClient();
  const parsedDate = params.targetDate ? new Date(params.targetDate) : new Date();
  const { monthKey, resetsAtLabel } = SubscriptionService.getMonthWindow(
    isNaN(parsedDate.getTime()) ? new Date() : parsedDate
  );

  const effectivePostId = (params.postId || '').trim() || `direct_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  let effectiveUserId = (params.ownerUserId || '').trim();
  const cleanWs =
    params.workspaceId && UUID_REGEX.test(params.workspaceId.trim()) ? params.workspaceId.trim() : null;

  if (!effectiveUserId && cleanWs && client) {
    const { data: ws } = await client
      .from('workspaces')
      .select('user_id')
      .eq('id', cleanWs)
      .maybeSingle();
    if (ws?.user_id) effectiveUserId = String(ws.user_id);
  }

  if (!effectiveUserId) {
    const issuedAt = Date.now();
    const signature = signQuotaPayload({
      userId: '',
      monthKey,
      usedCount: 0,
      limit: FREE_MONTHLY_POST_LIMIT,
      planId: 'free',
      issuedAt,
    });
    return {
      allowed: false,
      status: 401,
      planId: 'free',
      usedCount: 0,
      limit: FREE_MONTHLY_POST_LIMIT,
      remaining: 0,
      monthKey,
      postId: effectivePostId,
      reason: 'Authenticated user identity is required to consume posting allowance.',
      signature,
      issuedAt,
    };
  }

  // Fast-path check for active paid subscription
  const sub = await SubscriptionService.getUserSubscription(effectiveUserId, params.email || undefined);
  if (sub.planId !== 'free') {
    const issuedAt = Date.now();
    return {
      allowed: true,
      status: 200,
      planId: sub.planId,
      usedCount: 0,
      limit: -1,
      remaining: 999999,
      monthKey,
      postId: effectivePostId,
      signature: signQuotaPayload({
        userId: effectiveUserId,
        monthKey,
        usedCount: 0,
        limit: -1,
        planId: sub.planId,
        issuedAt,
      }),
      issuedAt,
    };
  }

  if (client) {
    try {
      const { data: rpcData, error: rpcErr } = await client.rpc('check_and_reserve_monthly_usage', {
        p_user_id: effectiveUserId,
        p_workspace_id: cleanWs,
        p_post_id: effectivePostId,
        p_month_key: monthKey,
        p_action_type: params.actionType || 'publish',
        p_idempotency_key: `srv_${monthKey}_${effectivePostId}`,
      });

      if (!rpcErr && rpcData && typeof rpcData === 'object') {
        const res = rpcData as {
          allowed?: boolean;
          plan_id?: string;
          used_count?: number;
          limit?: number;
          remaining?: number;
          reason?: string;
        };
        const issuedAt = Date.now();
        const planId = res.plan_id || 'free';
        const limit = typeof res.limit === 'number' ? res.limit : FREE_MONTHLY_POST_LIMIT;
        const usedCount = typeof res.used_count === 'number' ? res.used_count : 0;
        const remaining = typeof res.remaining === 'number' ? res.remaining : Math.max(0, limit - usedCount);
        const allowed = Boolean(res.allowed);
        return {
          allowed,
          status: allowed ? 200 : 403,
          planId,
          usedCount,
          limit,
          remaining,
          monthKey,
          postId: effectivePostId,
          reason: allowed
            ? undefined
            : res.reason ||
              `Free plan monthly limit reached (${usedCount}/${limit} successful or scheduled posts used across all channels; failed posts are excluded). Resets on ${resetsAtLabel}.`,
          signature: signQuotaPayload({
            userId: effectiveUserId,
            monthKey,
            usedCount,
            limit,
            planId,
            issuedAt,
          }),
          issuedAt,
        };
      }
    } catch (err) {
      console.warn('[PublishGuard] Atomic RPC check failed, falling back to strict DB query:', err);
    }

    // Strict fallback check directly against Postgres posts + post_usage_ledger
    try {
      let ledgerQuery = client
        .from('post_usage_ledger')
        .select('post_id, status')
        .eq('month_key', monthKey);
      if (cleanWs) {
        ledgerQuery = ledgerQuery.eq('workspace_id', cleanWs);
      } else {
        ledgerQuery = ledgerQuery.eq('user_id', effectiveUserId);
      }

      const { data: ledgerRows } = await ledgerQuery;
      const distinctIds = new Set<string>();
      for (const r of ledgerRows || []) {
        if (r.post_id && r.status !== 'failed' && r.status !== 'draft') {
          distinctIds.add(r.post_id);
        }
      }

      if (!distinctIds.has(effectivePostId) && distinctIds.size >= FREE_MONTHLY_POST_LIMIT) {
        const issuedAt = Date.now();
        return {
          allowed: false,
          status: 403,
          planId: 'free',
          usedCount: FREE_MONTHLY_POST_LIMIT,
          limit: FREE_MONTHLY_POST_LIMIT,
          remaining: 0,
          monthKey,
          postId: effectivePostId,
          reason: `Free plan monthly limit of ${FREE_MONTHLY_POST_LIMIT} successful or scheduled posts reached. Failed posts never count toward your limit. Upgrade for unlimited posting.`,
          signature: signQuotaPayload({
            userId: effectiveUserId,
            monthKey,
            usedCount: FREE_MONTHLY_POST_LIMIT,
            limit: FREE_MONTHLY_POST_LIMIT,
            planId: 'free',
            issuedAt,
          }),
          issuedAt,
        };
      }
    } catch {}
  }

  const issuedAt = Date.now();
  return {
    allowed: true,
    status: 200,
    planId: 'free',
    usedCount: 0,
    limit: FREE_MONTHLY_POST_LIMIT,
    remaining: FREE_MONTHLY_POST_LIMIT,
    monthKey,
    postId: effectivePostId,
    signature: signQuotaPayload({
      userId: effectiveUserId,
      monthKey,
      usedCount: 0,
      limit: FREE_MONTHLY_POST_LIMIT,
      planId: 'free',
      issuedAt,
    }),
    issuedAt,
  };
}

/**
 * Release any temporary quota reservation when publishing fails completely
 * so failed posts NEVER reduce a user's 10-post Free allowance.
 */
export async function releasePostQuotaOnFailure(params: {
  postId?: string | null;
  userId?: string | null;
  monthKey?: string;
}): Promise<void> {
  const cleanPostId = (params.postId || '').trim();
  if (!cleanPostId) return;
  await SubscriptionService.releaseFailedPostQuota({
    postId: cleanPostId,
    userId: params.userId || undefined,
    monthKey: params.monthKey,
  });
}

/**
 * Strip raw or decrypted OAuth credentials before returning account objects in API responses.
 */
export function sanitizePublicAccount<T extends object>(account: T): Omit<
  T,
  'accessToken' | 'refreshToken' | 'access_token' | 'refresh_token'
> & {
  hasAccessToken: boolean;
} {
  const clone: Record<string, unknown> = { ...(account as Record<string, unknown>) };
  const hasToken = Boolean(clone.accessToken || clone.access_token);
  delete clone.accessToken;
  delete clone.refreshToken;
  delete clone.access_token;
  delete clone.refresh_token;
  clone.hasAccessToken = hasToken;
  return clone as Omit<T, 'accessToken' | 'refreshToken' | 'access_token' | 'refresh_token'> & {
    hasAccessToken: boolean;
  };
}

/**
 * Shared security & quota guard for all platform publishing routes.
 * Authenticates the caller, verifies workspace isolation, and atomically
 * reserves a monthly quota slot inside Postgres before platform dispatch.
 */
export async function authorizeAndReservePublishRequest(
  req: NextRequest,
  body: Record<string, unknown>
): Promise<
  | {
      ok: true;
      auth: AuthenticatedRequestContext;
      workspaceId: string | null;
      ownerUserId: string | null;
      quota: QuotaReservationResult;
      releaseIfStandaloneFailure: () => Promise<void>;
    }
  | {
      ok: false;
      response: Response;
    }
> {
  const auth = await authenticateApiRequest(req);
  if (!auth.ok) {
    return {
      ok: false,
      response: Response.json({ success: false, error: auth.error }, { status: auth.status }),
    };
  }

  const wsAuth = await resolveAndAuthorizeWorkspace(
    auth,
    typeof body?.workspaceId === 'string' ? body.workspaceId : null
  );
  if (!wsAuth.ok) {
    return {
      ok: false,
      response: Response.json({ success: false, error: wsAuth.error }, { status: wsAuth.status }),
    };
  }

  const postId = typeof body?.postId === 'string' ? body.postId.trim() : '';
  const rawTargetDate = body?.scheduledTimestamp ?? body?.scheduledFor;
  const quota = await enforceServerPublishQuota({
    ownerUserId: wsAuth.ownerUserId,
    email: auth.email,
    workspaceId: wsAuth.workspaceId,
    postId: postId || undefined,
    actionType: 'publish',
    targetDate:
      typeof rawTargetDate === 'string' || rawTargetDate instanceof Date ? rawTargetDate : undefined,
  });

  if (!quota.allowed) {
    return {
      ok: false,
      response: Response.json(
        {
          success: false,
          code: 'MONTHLY_POST_LIMIT_REACHED',
          error: quota.reason || `Free plan monthly limit of ${FREE_MONTHLY_POST_LIMIT} posts reached.`,
          quota: {
            planId: quota.planId,
            usedCount: quota.usedCount,
            limit: quota.limit,
            remaining: quota.remaining,
            signature: quota.signature,
            issuedAt: quota.issuedAt,
          },
        },
        { status: quota.status || 403 }
      ),
    };
  }

  const releaseIfStandaloneFailure = async () => {
    if (!postId) {
      await releasePostQuotaOnFailure({
        postId: quota.postId,
        userId: wsAuth.ownerUserId,
        monthKey: quota.monthKey,
      });
    }
  };

  return {
    ok: true,
    auth,
    workspaceId: wsAuth.workspaceId,
    ownerUserId: wsAuth.ownerUserId,
    quota,
    releaseIfStandaloneFailure,
  };
}
