import { NextRequest, NextResponse } from 'next/server';
import {
  authenticateApiRequest,
  getServerSupabaseClient,
  resolveAndAuthorizeWorkspace,
  sanitizePublicAccount,
} from '@/lib/publishGuard';
import {
  getUserAccessibleWorkspaceIds,
  mapAccountToDbAccount,
  mapDbAccountToAccount,
} from '@/lib/db';
import { SubscriptionService } from '@/lib/subscription';
import { SocialAccount } from '@/types/social';

export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateApiRequest(req);
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.error }, { status: auth.status });
    }

    const body = (await req.json().catch(() => ({}))) as {
      account?: SocialAccount;
      userId?: string;
      workspaceId?: string;
    };

    const account = body.account;
    if (!account || !account.id || !account.platform) {
      return NextResponse.json(
        { success: false, message: 'Valid account payload is required.' },
        { status: 400 }
      );
    }

    const wsCheck = await resolveAndAuthorizeWorkspace(auth, body.workspaceId);
    if (!wsCheck.ok || !wsCheck.workspaceId) {
      return NextResponse.json(
        {
          success: false,
          message: !wsCheck.ok ? wsCheck.error : 'Unable to resolve authorized workspace.',
        },
        { status: 403 }
      );
    }

    const authHeader = req.headers.get('authorization') || '';
    const jwt = authHeader.replace(/^Bearer\s+/i, '').trim() || undefined;
    const client = getServerSupabaseClient(jwt);
    if (!client) {
      return NextResponse.json(
        { success: false, message: 'Database unavailable.' },
        { status: 500 }
      );
    }

    const targetWsId = wsCheck.workspaceId;
    const ownerUserId = wsCheck.ownerUserId || auth.userId || undefined;
    const ownedWsIds = ownerUserId
      ? await getUserAccessibleWorkspaceIds(ownerUserId, targetWsId)
      : [targetWsId];
    const effectiveWsIds = ownedWsIds.length > 0 ? ownedWsIds : [targetWsId];

    // 1. Check duplicate or reconnect across all owned workspaces
    let existingQuery = client
      .from('connected_accounts')
      .select('id, workspace_id, platform, username, page_id, access_token')
      .eq('platform', account.platform);

    if (effectiveWsIds.length === 1) {
      existingQuery = existingQuery.eq('workspace_id', effectiveWsIds[0]);
    } else {
      existingQuery = existingQuery.in('workspace_id', effectiveWsIds);
    }

    const { data: existingRows } = await existingQuery;

    let matchedExistingId: string | null = null;
    let matchedWorkspaceId: string = targetWsId;
    if (Array.isArray(existingRows)) {
      const match = existingRows.find((r) => {
        if (r.id === account.id) return true;
        if (account.pageId && r.page_id === account.pageId) return true;
        if (
          account.username &&
          r.username &&
          account.username.replace(/^@/, '').toLowerCase() === r.username.replace(/^@/, '').toLowerCase()
        ) {
          return true;
        }
        return false;
      });
      if (match?.id) {
        matchedExistingId = match.id;
        if (match.workspace_id) matchedWorkspaceId = match.workspace_id;
      }
    }

    const effectiveAccount: SocialAccount = matchedExistingId
      ? { ...account, id: matchedExistingId }
      : account;

    // 2. Enforce plan channel cap if adding a net-new channel
    if (!matchedExistingId) {
      let countQuery = client
        .from('connected_accounts')
        .select('id, platform, page_id');
      if (effectiveWsIds.length === 1) {
        countQuery = countQuery.eq('workspace_id', effectiveWsIds[0]);
      } else {
        countQuery = countQuery.in('workspace_id', effectiveWsIds);
      }
      const { data: wsAccountRows } = await countQuery;

      const validTotalChannels = (wsAccountRows || []).filter(
        (r) =>
          r.id !== 'li_org_planposter' &&
          r.page_id !== 'urn:li:organization:planposter' &&
          r.platform !== 'pinterest'
      ).length;

      const limitCheck = await SubscriptionService.checkCanConnectChannel(
        ownerUserId,
        auth.email || undefined,
        validTotalChannels
      );

      if (!limitCheck.allowed) {
        return NextResponse.json(
          {
            success: false,
            isDuplicate: false,
            limitReached: true,
            limit: limitCheck.limit,
            current: limitCheck.current,
            planId: limitCheck.planId,
            message: limitCheck.reason,
          },
          { status: 403 }
        );
      }
    }

    // 3. Ensure target workspace exists in public.workspaces (prevents connected_accounts_workspace_id_fkey)
    const effectiveWsId = matchedExistingId ? matchedWorkspaceId : targetWsId;
    if (effectiveWsId && ownerUserId) {
      const { data: wsExists } = await client
        .from('workspaces')
        .select('id')
        .eq('id', effectiveWsId)
        .maybeSingle();
      if (!wsExists?.id) {
        await client.from('workspaces').insert({
          id: effectiveWsId,
          user_id: ownerUserId,
          name: 'Personal Workspace',
          slug: `ws-${ownerUserId.slice(0, 8)}-${effectiveWsId.slice(0, 4)}`,
          role: 'owner',
          created_at: new Date().toISOString(),
        });
      }
    }

    // 4. Encrypt OAuth tokens strictly on the server with AES-256-GCM before persisting
    const dbAcc = mapAccountToDbAccount(effectiveAccount, effectiveWsId);
    let { data: savedRow, error: upsertErr } = await client
      .from('connected_accounts')
      .upsert(dbAcc)
      .select('*')
      .maybeSingle();

    if (
      upsertErr &&
      !matchedExistingId &&
      (upsertErr.message?.includes('UNAUTHORIZED_WORKSPACE') ||
        upsertErr.message?.includes('duplicate key') ||
        upsertErr.code === '23505' ||
        upsertErr.code === '42501')
    ) {
      const scopedAccount: SocialAccount = {
        ...effectiveAccount,
        id: `${effectiveAccount.id}_${targetWsId.slice(0, 8)}`,
      };
      const retryDbAcc = mapAccountToDbAccount(scopedAccount, targetWsId);
      const retryRes = await client
        .from('connected_accounts')
        .upsert(retryDbAcc)
        .select('*')
        .maybeSingle();
      savedRow = retryRes.data;
      upsertErr = retryRes.error;
    }

    if (upsertErr) {
      const isLimitErr = upsertErr.message?.includes('CHANNEL_LIMIT_REACHED');
      return NextResponse.json(
        {
          success: false,
          limitReached: isLimitErr,
          message: upsertErr.message,
        },
        { status: isLimitErr ? 403 : 500 }
      );
    }

    const safeAccount = savedRow ? sanitizePublicAccount(mapDbAccountToAccount(savedRow) as unknown as Record<string, unknown>) : undefined;

    return NextResponse.json({
      success: true,
      isDuplicate: Boolean(matchedExistingId),
      account: safeAccount,
      message: matchedExistingId ? 'Existing channel reconnected successfully!' : 'Account connected successfully!',
    });
  } catch (err: unknown) {
    console.error('[ChannelsSaveAPI] Error:', err);
    const msg = err instanceof Error ? err.message : 'Failed to save connected channel.';
    return NextResponse.json(
      { success: false, message: msg },
      { status: 500 }
    );
  }
}
