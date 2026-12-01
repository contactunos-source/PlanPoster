import { NextRequest, NextResponse } from 'next/server';
import {
  authenticateApiRequest,
  getServerSupabaseClient,
  resolveAndAuthorizeWorkspace,
} from '@/lib/publishGuard';
import { getSafeAccessToken, decryptToken } from '@/lib/encryption';

export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateApiRequest(req);
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await req.json();
    const { accountId, workspaceId } = body;

    if (!accountId) {
      return NextResponse.json({ error: 'Missing accountId parameter' }, { status: 400 });
    }

    const client = getServerSupabaseClient();
    if (!client) {
      return NextResponse.json({ error: 'Database unavailable' }, { status: 500 });
    }

    // 1. Fetch account to verify ownership & revoke OAuth tokens cleanly
    const { data: acc } = await client
      .from('connected_accounts')
      .select('id, workspace_id, platform, access_token, refresh_token')
      .eq('id', accountId)
      .maybeSingle();

    const targetWsId = acc?.workspace_id || workspaceId || null;
    const wsCheck = await resolveAndAuthorizeWorkspace(auth, targetWsId);
    if (!wsCheck.ok) {
      return NextResponse.json({ error: wsCheck.error }, { status: wsCheck.status });
    }

    console.log(`[Channel Delete] Deleting channel ${accountId} from workspace ${wsCheck.workspaceId}`);

    if (acc && acc.platform === 'youtube') {
      const tokenToRevoke = acc.refresh_token
        ? decryptToken(acc.refresh_token)
        : getSafeAccessToken(acc.access_token);
      if (tokenToRevoke) {
        fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(tokenToRevoke)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        }).catch((revErr) => console.warn('[Channel Delete] Google token revocation warning:', revErr));
      }
    }

    // 2. Remove pending scheduled jobs for this account
    try {
      await client.from('scheduled_jobs').delete().eq('account_id', accountId).eq('status', 'pending');
    } catch (jobErr) {
      console.warn('[Channel Delete] Job cleanup notice:', jobErr);
    }

    // 3. Delete from connected_accounts
    let query = client.from('connected_accounts').delete().eq('id', accountId);
    if (workspaceId) {
      query = query.eq('workspace_id', workspaceId);
    }
    const { error: deleteErr } = await query;

    if (deleteErr) {
      console.error('[Channel Delete] Supabase error deleting account:', deleteErr);
      return NextResponse.json({ error: deleteErr.message }, { status: 500 });
    }

    // 3. Clean up target_account_ids on draft/scheduled posts targeting this channel
    try {
      const { data: affectedPosts } = await client
        .from('posts')
        .select('id, target_account_ids')
        .contains('target_account_ids', [accountId]);

      if (affectedPosts && affectedPosts.length > 0) {
        for (const post of affectedPosts) {
          const updatedTargets = (post.target_account_ids || []).filter((id: string) => id !== accountId);
          await client
            .from('posts')
            .update({ target_account_ids: updatedTargets })
            .eq('id', post.id);
        }
      }
    } catch (postCleanupErr) {
      console.warn('[Channel Delete] Post target cleanup notice:', postCleanupErr);
    }

    return NextResponse.json({
      success: true,
      message: 'Channel disconnected, stored tokens purged, and pending queues updated.',
    });
  } catch (error: unknown) {
    console.error('[Channel Delete] Error:', error);
    const msg = error instanceof Error ? error.message : 'Failed to delete channel';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
