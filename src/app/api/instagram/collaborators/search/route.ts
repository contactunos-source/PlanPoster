import { NextRequest, NextResponse } from 'next/server';
import { getServerSupabaseClient } from '@/lib/publishGuard';
import { getSafeAccessToken } from '@/lib/encryption';
import { mapDbAccountToAccount } from '@/lib/db';

export interface CollaboratorProfileResult {
  id: string;
  username: string;
  name: string;
  avatarUrl: string;
  followersCount?: number;
  source: 'connected_account' | 'meta_me' | 'meta_business_discovery';
  verified: boolean;
  isSelf?: boolean;
}

function normalizeToken(raw: string): string {
  let clean = (raw || '').trim();
  if (clean.startsWith('enc:v1:')) {
    clean = getSafeAccessToken(clean);
  }
  if (clean.startsWith('{') && clean.includes('access_token')) {
    try {
      const parsed = JSON.parse(clean);
      clean = (parsed.access_token || clean).trim();
    } catch {}
  }
  return clean;
}

async function fetchOwnInstagramProfile(igUserId: string, token: string): Promise<{
  id?: string;
  username?: string;
  name?: string;
  profile_picture_url?: string;
} | null> {
  try {
    const cleanToken = normalizeToken(token);
    if (!cleanToken) return null;
    const isIgToken = cleanToken.startsWith('IG');
    const url = isIgToken
      ? `https://graph.instagram.com/v21.0/me?fields=id,user_id,username,name,profile_picture_url&access_token=${encodeURIComponent(cleanToken)}`
      : `https://graph.facebook.com/v20.0/${encodeURIComponent(igUserId)}?fields=id,username,name,profile_picture_url&access_token=${encodeURIComponent(cleanToken)}`;

    const res = await fetch(url, { next: { revalidate: 0 } });
    const data = await res.json().catch(() => null);
    if (data && !data.error && data.username) {
      return data;
    }
  } catch {}
  return null;
}

async function lookupViaBusinessDiscovery(
  igBusinessId: string,
  fbToken: string,
  targetUsername: string
): Promise<{ profile?: CollaboratorProfileResult; errorMessage?: string }> {
  try {
    const cleanToken = normalizeToken(fbToken);
    if (!cleanToken || cleanToken.startsWith('IG')) {
      return {};
    }

    const fields = `business_discovery.username(${encodeURIComponent(targetUsername)}){id,username,name,profile_picture_url,followers_count}`;
    const res = await fetch(
      `https://graph.facebook.com/v20.0/${encodeURIComponent(igBusinessId)}?fields=${fields}&access_token=${encodeURIComponent(cleanToken)}`,
      { next: { revalidate: 0 } }
    );
    const data = await res.json().catch(() => null);
    if (data?.business_discovery?.username) {
      const bd = data.business_discovery;
      return {
        profile: {
          id: String(bd.id || bd.username),
          username: String(bd.username).toLowerCase(),
          name: String(bd.name || bd.username),
          avatarUrl: bd.profile_picture_url || '',
          followersCount: typeof bd.followers_count === 'number' ? bd.followers_count : undefined,
          source: 'meta_business_discovery',
          verified: true,
        },
      };
    }

    if (data?.error?.message) {
      return { errorMessage: data.error.message };
    }
  } catch (err) {
    return { errorMessage: err instanceof Error ? err.message : 'Meta Business Discovery lookup error' };
  }
  return {};
}

export async function GET(req: NextRequest) {
  try {
    const url = new URL(req.url);
    const rawQuery = (url.searchParams.get('q') || '').trim();
    const cleanQuery = rawQuery.replace(/^@+/, '').trim().toLowerCase();
    const workspaceIdParam = (url.searchParams.get('workspaceId') || '').trim();
    const sourceAccountId = (url.searchParams.get('sourceAccountId') || '').trim();

    const authHeader = req.headers.get('authorization') || '';
    const jwt = authHeader.replace(/^Bearer\s+/i, '').trim() || undefined;
    const db = getServerSupabaseClient(jwt);

    if (!db) {
      return NextResponse.json({
        results: [],
        query: cleanQuery,
        lookupMode: 'offline',
        lookupNote: 'Database service unavailable for live account lookup.',
      });
    }

    // Resolve workspace safely from parameter or sourceAccountId
    let effectiveWorkspaceId = workspaceIdParam;
    if (!workspaceIdParam && sourceAccountId) {
      const { data: srcRow } = await db
        .from('connected_accounts')
        .select('workspace_id')
        .eq('id', sourceAccountId)
        .maybeSingle();
      if (srcRow?.workspace_id) {
        effectiveWorkspaceId = srcRow.workspace_id;
      }
    }

    if (!effectiveWorkspaceId) {
      return NextResponse.json({
        results: [],
        query: cleanQuery,
        lookupMode: 'unscoped',
      });
    }

    const { data: wsAccountsRows, error: accErr } = await db
      .from('connected_accounts')
      .select('*')
      .eq('workspace_id', effectiveWorkspaceId);

    if (accErr) {
      return NextResponse.json(
        { error: `Failed to query workspace accounts: ${accErr.message}` },
        { status: 500 }
      );
    }

    const wsAccounts = (wsAccountsRows || []).map(mapDbAccountToAccount);
    const igAccounts = wsAccounts.filter((a) => a.platform === 'instagram');
    const fbAccounts = wsAccounts.filter((a) => a.platform === 'facebook');

    const results: CollaboratorProfileResult[] = [];
    const seenUsernames = new Set<string>();

    // 1. Match connected Instagram profiles in the workspace (and enrich with live /me logo & display name)
    await Promise.all(
      igAccounts.map(async (acc) => {
        const cleanAccUsername = (acc.username || '').replace(/^@+/, '').toLowerCase();
        const displayName = acc.displayName || acc.username || 'Instagram Account';
        const isMatch =
          !cleanQuery ||
          cleanAccUsername.includes(cleanQuery) ||
          displayName.toLowerCase().includes(cleanQuery);

        if (!isMatch) return;

        const cleanToken = normalizeToken(acc.accessToken || '');
        const igNumericId = (acc.pageId || acc.id || '').replace(/^ig_/, '');
        const liveProfile = cleanToken ? await fetchOwnInstagramProfile(igNumericId, cleanToken) : null;

        const resolvedUsername = (liveProfile?.username || cleanAccUsername || acc.id).toLowerCase();
        if (!resolvedUsername || seenUsernames.has(resolvedUsername)) return;
        seenUsernames.add(resolvedUsername);

        results.push({
          id: liveProfile?.id || acc.id,
          username: resolvedUsername,
          name: liveProfile?.name || displayName,
          avatarUrl: liveProfile?.profile_picture_url || acc.avatarUrl || `/api/accounts/avatar/${encodeURIComponent(acc.id)}`,
          followersCount: acc.followersCount,
          source: liveProfile ? 'meta_me' : 'connected_account',
          verified: true,
          isSelf: Boolean(sourceAccountId && acc.id === sourceAccountId),
        });
      })
    );

    // 2. If exact username query is entered, try Meta's official Business Discovery via any EAA Page token in workspace
    let lookupMode: 'graph_business_discovery' | 'connected_accounts_only' = 'connected_accounts_only';
    let lookupNote = '';

    const normalizedUsernameCandidate = /^[a-z0-9._]{1,30}$/.test(cleanQuery) ? cleanQuery : '';
    if (normalizedUsernameCandidate && !seenUsernames.has(normalizedUsernameCandidate)) {
      // Find an EAA-backed Instagram Business account or Facebook Page linked to an IG Business account
      let businessIgId: string | null = null;
      let businessFbToken: string | null = null;

      for (const igAcc of igAccounts) {
        const tok = normalizeToken(igAcc.accessToken || '');
        if (tok && !tok.startsWith('IG')) {
          businessIgId = (igAcc.pageId || igAcc.id || '').replace(/^ig_/, '');
          businessFbToken = tok;
          break;
        }
      }

      if (!businessFbToken && fbAccounts.length > 0) {
        for (const fbAcc of fbAccounts) {
          const tok = normalizeToken(fbAcc.accessToken || '');
          const pgId = (fbAcc.pageId || fbAcc.id || '').replace(/^fb_/, '');
          if (!tok || !pgId) continue;
          try {
            const linkRes = await fetch(
              `https://graph.facebook.com/v20.0/${encodeURIComponent(pgId)}?fields=instagram_business_account&access_token=${encodeURIComponent(tok)}`,
              { next: { revalidate: 0 } }
            );
            const linkData = await linkRes.json().catch(() => null);
            if (linkData?.instagram_business_account?.id) {
              businessIgId = linkData.instagram_business_account.id;
              businessFbToken = tok;
              break;
            }
          } catch {}
        }
      }

      if (businessIgId && businessFbToken) {
        lookupMode = 'graph_business_discovery';
        const bdRes = await lookupViaBusinessDiscovery(
          businessIgId,
          businessFbToken,
          normalizedUsernameCandidate
        );
        if (bdRes.profile) {
          seenUsernames.add(bdRes.profile.username);
          results.unshift(bdRes.profile);
        } else if (bdRes.errorMessage) {
          lookupNote = `Meta Business Discovery could not verify @${normalizedUsernameCandidate}: only public Professional (Business/Creator) accounts can be looked up or invited as collaborators.`;
        }
      } else {
        lookupNote =
          'Live external @username profile search requires a Facebook-linked Instagram Business token; your connected accounts are shown above, or enter an exact public Professional @username.';
      }
    }

    return NextResponse.json({
      results,
      query: cleanQuery,
      lookupMode,
      lookupNote: lookupNote || undefined,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Collaborator profile lookup failed' },
      { status: 500 }
    );
  }
}
