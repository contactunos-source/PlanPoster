import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { SubscriptionService, OFFICIAL_PLANS } from '@/lib/subscription';
import { getUserAccessibleWorkspaceIds } from '@/lib/db';
import { SUPABASE_PUBLIC_URL, SUPABASE_PUBLIC_ANON_KEY } from '@/lib/supabase';

const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = req.nextUrl;
    const reqUserId = searchParams.get('userId') || '';
    const reqEmail = searchParams.get('email') || '';
    const workspaceId = searchParams.get('workspaceId') || '';

    const authHeader = req.headers.get('authorization') || '';
    const jwtMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    const jwt = jwtMatch?.[1]?.trim() || '';

    const keyToUse = supabaseServiceKey || SUPABASE_PUBLIC_ANON_KEY;
    const client = SUPABASE_PUBLIC_URL && keyToUse
      ? createClient(SUPABASE_PUBLIC_URL, keyToUse, {
          auth: { persistSession: false },
          global: !supabaseServiceKey && jwt ? { headers: { Authorization: `Bearer ${jwt}` } } : undefined,
        })
      : null;

    // Resolve verified user identity from JWT when available so query params cannot spoof another user
    let userId = reqUserId;
    let email = reqEmail;
    let authCreatedAt: string | null = null;
    if (client && jwt) {
      try {
        const { data: userData } = await client.auth.getUser(jwt);
        if (userData?.user?.id) {
          userId = userData.user.id;
          email = userData.user.email || reqEmail;
          authCreatedAt = userData.user.created_at || null;
        }
      } catch (e) {
        console.warn('[ProfileMenuAPI] JWT lookup notice:', e);
      }
    }

    let profile: any = null;
    let rpcProfile: any = null;
    let subscription: any = null;
    let workspace: any = null;
    let channelsCount = 0;

    // Fetch verified subscription from SubscriptionService (dual-persistence: Supabase + JSON fallback)
    try {
      subscription = await SubscriptionService.getUserSubscription(userId, email);
    } catch (e) {
      console.warn('[ProfileMenuAPI] Error fetching subscription via SubscriptionService:', e);
    }

    if (client) {
      // 0. If user JWT is present, load canonical organization + creation date via scoped RPC
      if (jwt) {
        try {
          const userClient = createClient(SUPABASE_PUBLIC_URL, SUPABASE_PUBLIC_ANON_KEY, {
            auth: { persistSession: false },
            global: { headers: { Authorization: `Bearer ${jwt}` } },
          });
          const { data: rpcData } = await userClient.rpc('get_my_organization_profile');
          if (rpcData) {
            rpcProfile = rpcData;
          }
        } catch (e) {
          console.warn('[ProfileMenuAPI] Notice invoking get_my_organization_profile:', e);
        }
      }

      // 1. Fetch user profile
      try {
        if (userId || email) {
          let query = client.from('user_profiles').select('*');
          if (userId && email) {
            query = query.or(`id.eq.${userId},email.eq.${email}`);
          } else if (userId) {
            query = query.eq('id', userId);
          } else if (email) {
            query = query.eq('email', email);
          }
          const { data } = await query.limit(1).maybeSingle();
          profile = data;
        }
      } catch (e) {
        console.warn('[ProfileMenuAPI] Error fetching profile:', e);
      }

      // 2. Fetch active subscription
      try {
        if (userId || email) {
          let subQuery = client.from('subscriptions').select('*');
          if (userId && email) {
            subQuery = subQuery.or(`user_id.eq.${userId},user_id.eq.${email}`);
          } else if (userId) {
            subQuery = subQuery.eq('user_id', userId);
          } else if (email) {
            subQuery = subQuery.eq('user_id', email);
          }
          const { data: subData } = await subQuery
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();
          if (subData) {
            subscription = subData;
          }
        }
      } catch (e) {
        console.warn('[ProfileMenuAPI] Error fetching subscription:', e);
      }

      // 3. Verify accessible workspaces strictly scoped to userId (never trust raw workspaceId without ownership check)
      const allowedWsIds = userId ? await getUserAccessibleWorkspaceIds(userId, workspaceId || undefined) : [];

      try {
        if (allowedWsIds.length > 0 || userId) {
          let wsQuery = client.from('workspaces').select('*');
          if (allowedWsIds.length > 0) {
            wsQuery = wsQuery.in('id', allowedWsIds);
          } else {
            wsQuery = wsQuery.eq('user_id', userId);
          }
          const { data: wsData } = await wsQuery.limit(1).maybeSingle();
          workspace = wsData;
        }
      } catch (e) {
        console.warn('[ProfileMenuAPI] Error fetching workspace:', e);
      }

      // 4. Fetch connected accounts / channels count strictly within verified accessible workspaces
      try {
        if (allowedWsIds.length > 0) {
          const { count } = await client
            .from('connected_accounts')
            .select('*', { count: 'exact', head: true })
            .in('workspace_id', allowedWsIds);
          if (typeof count === 'number') {
            channelsCount = count;
          }
        }
      } catch (e) {
        console.warn('[ProfileMenuAPI] Error fetching accounts count:', e);
      }
    }

    // Determine normalized plan name and actual status
    const rawPlan = subscription?.planId || subscription?.plan_id || rpcProfile?.plan || profile?.plan || 'free';
    const planId = SubscriptionService.normalizePlanId(rawPlan);
    const planConfig = OFFICIAL_PLANS[planId];
    const planDisplayName = `${planConfig.name} plan`;
    const planTier = planId === 'free' ? 'Free' : planConfig.name;

    const planStatus = subscription?.status || (rawPlan !== 'free' ? 'active' : 'free');

    // Organization / Workspace name (prioritize saved user_profiles.organization_name)
    const profileOrg = typeof (rpcProfile?.organizationName || profile?.organization_name) === 'string'
      ? String(rpcProfile?.organizationName || profile?.organization_name).trim()
      : '';
    const wsOrg = workspace?.name &&
      !['PostingTube', 'Plan Poster', 'Personal Workspace', 'My Workspace'].includes(workspace.name)
        ? String(workspace.name).trim()
        : '';
    const orgName =
      (profileOrg && profileOrg !== 'My organization' ? profileOrg : '') ||
      wsOrg ||
      profileOrg ||
      'My organization';

    const createdAt = rpcProfile?.createdAt || profile?.created_at || authCreatedAt || workspace?.created_at || null;

    return NextResponse.json({
      success: true,
      profile: {
        userId: userId || rpcProfile?.userId || profile?.id || '',
        email: email || rpcProfile?.email || profile?.email || '',
        fullName: rpcProfile?.fullName || profile?.full_name || email.split('@')[0] || 'Creator',
        avatarUrl: rpcProfile?.avatarUrl || profile?.avatar_url || '',
        organizationName: orgName,
        createdAt,
        planName: planDisplayName,
        planTier,
        planStatus,
        channelsCount,
      },
    });
  } catch (err: any) {
    if (err?.digest?.startsWith('NEXT_')) throw err;
    console.error('[ProfileMenuAPI] Error:', err);
    return NextResponse.json(
      { error: err?.message || 'Failed to fetch profile menu data' },
      { status: 500 }
    );
  }
}
