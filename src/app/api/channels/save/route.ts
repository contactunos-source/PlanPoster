import { NextRequest, NextResponse } from 'next/server';
import {
  authenticateApiRequest,
  getServerSupabaseClient,
  resolveAndAuthorizeWorkspace,
  sanitizePublicAccount,
} from '@/lib/publishGuard';
import { mapAccountToDbAccount, mapDbAccountToAccount } from '@/lib/db';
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

    const client = getServerSupabaseClient();
    if (!client) {
      return NextResponse.json(
        { success: false, message: 'Database unavailable.' },
        { status: 500 }
      );
    }

    const targetWsId = wsCheck.workspaceId;
    const ownerUserId = wsCheck.ownerUserId || auth.userId || undefined;

    // 1. Check duplicate or reconnect within workspace
    const { data: existingRows } = await client
      .from('connected_accounts')
      .select('id, platform, username, page_id, access_token')
      .eq('workspace_id', targetWsId)
      .eq('platform', account.platform);

    let matchedExistingId: string | null = null;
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
      }
    }

    const effectiveAccount: SocialAccount = matchedExistingId
      ? { ...account, id: matchedExistingId }
      : account;

    // 2. Enforce plan channel cap if adding a net-new channel
    if (!matchedExistingId) {
      const { data: wsAccountRows } = await client
        .from('connected_accounts')
        .select('id, platform, page_id')
        .eq('workspace_id', targetWsId);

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

    // 3. Encrypt OAuth tokens strictly on the server with AES-256-GCM before persisting
    const dbAcc = mapAccountToDbAccount(effectiveAccount, targetWsId);
    const { data: savedRow, error: upsertErr } = await client
      .from('connected_accounts')
      .upsert(dbAcc)
      .select('*')
      .maybeSingle();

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
