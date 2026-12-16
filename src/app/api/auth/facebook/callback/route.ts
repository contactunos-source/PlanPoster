import { NextRequest, NextResponse } from 'next/server';
import { DatabaseService } from '@/lib/db';
import { SocialAccount } from '@/types/social';
import { mirrorAvatarToPermanentStorage } from '@/lib/avatarStorage';

/**
 * Handles Pure Facebook OAuth 2.0 Callback.
 * - Exchanges code for user token
 * - Upgrades to 60-day long-lived token
 * - Discovers Facebook Pages managed by user
 * - Directly persists discovered Facebook Pages into Supabase
 * - Strictly returns platform: 'facebook' (zero cross-linking with Instagram)
 */
export async function GET(req: NextRequest) {
  const searchParams = req.nextUrl.searchParams;
  const code = searchParams.get('code');
  const error = searchParams.get('error');
  const errorDescription = searchParams.get('error_description');
  const stateRaw = searchParams.get('state');

  const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || '';
  const proto = req.headers.get('x-forwarded-proto') || (host && !host.includes('localhost') ? 'https' : 'http');
  const requestOrigin = host ? `${proto}://${host}` : req.nextUrl.origin;

  const isLocalhost = host.includes('localhost') || host.includes('127.0.0.1');
  const defaultBaseUrl = isLocalhost
    ? requestOrigin
    : (process.env.APP_URL ||
       process.env.NEXT_PUBLIC_APP_URL ||
       (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : requestOrigin));
  let redirectUri = `${defaultBaseUrl}/api/auth/facebook/callback`;
  const appId = process.env.FACEBOOK_APP_ID || process.env.NEXT_PUBLIC_FACEBOOK_APP_ID;
  const appSecret = process.env.FACEBOOK_APP_SECRET;

  let workspaceId = '';
  let userId = '';
  let scopeMode = 'full';
  let returnBaseUrl = defaultBaseUrl;

  if (stateRaw) {
    try {
      const parsed = JSON.parse(decodeURIComponent(stateRaw));
      workspaceId = parsed.workspaceId || '';
      userId = parsed.userId || '';
      if (parsed.scopeMode) scopeMode = parsed.scopeMode;
      if (parsed.returnUrl) returnBaseUrl = parsed.returnUrl;
      if (parsed.usedRedirectUri) redirectUri = parsed.usedRedirectUri;
    } catch {
      workspaceId = stateRaw;
    }
  }

  const makeRedirect = (params: Record<string, string>) => {
    const target = new URL('/dashboard', returnBaseUrl);
    target.searchParams.set('tab', 'connections');
    target.searchParams.set('platform', 'facebook');
    if (workspaceId) {
      target.searchParams.set('workspace_id', workspaceId);
    }
    for (const [k, v] of Object.entries(params)) {
      target.searchParams.set(k, v);
    }
    return NextResponse.redirect(target.toString());
  };

  // If Meta reported an authorization error or user cancelled
  if (error || !code) {
    if (error === 'access_denied') {
      return makeRedirect({
        error: 'Facebook authorization was cancelled or denied by user.',
      });
    }

    if ((error === 'invalid_scope' || errorDescription?.includes('Invalid Scopes')) && scopeMode !== 'core') {
      const fallbackUrl = new URL('/api/auth/facebook', returnBaseUrl);
      if (workspaceId) fallbackUrl.searchParams.set('workspace_id', workspaceId);
      if (userId) fallbackUrl.searchParams.set('user_id', userId);
      fallbackUrl.searchParams.set('scope_mode', 'core');
      return NextResponse.redirect(fallbackUrl.toString());
    }

    return makeRedirect({
      error: errorDescription || error || 'Facebook authorization could not be completed.',
    });
  }

  if (!appId || !appSecret) {
    return makeRedirect({
      error: 'Missing FACEBOOK_APP_ID or FACEBOOK_APP_SECRET in server environment.',
    });
  }

  try {
    // 1. Exchange authorization code for User Access Token
    const tokenUrl = `https://graph.facebook.com/v20.0/oauth/access_token?client_id=${encodeURIComponent(
      appId
    )}&client_secret=${encodeURIComponent(appSecret)}&redirect_uri=${encodeURIComponent(
      redirectUri
    )}&code=${encodeURIComponent(code)}`;

    const tokenRes = await fetch(tokenUrl);
    const tokenData = await tokenRes.json();

    if (tokenData.error) {
      return makeRedirect({
        error: tokenData.error.message || 'Failed to exchange authorization code with Meta.',
      });
    }

    const shortLivedToken = tokenData.access_token;

    // 2. Exchange for 60-day Long-Lived User Token
    const longLivedUrl = `https://graph.facebook.com/v20.0/oauth/access_token?grant_type=fb_exchange_token&client_id=${encodeURIComponent(
      appId
    )}&client_secret=${encodeURIComponent(appSecret)}&fb_exchange_token=${encodeURIComponent(
      shortLivedToken
    )}`;

    const longLivedRes = await fetch(longLivedUrl);
    const longLivedData = await longLivedRes.json();
    const userToken = longLivedData.access_token || shortLivedToken;

    // 3. Discover Facebook Pages
    interface DetectedChannel {
      id: string;
      name: string;
      avatarUrl: string;
      accessToken: string;
      platform: 'facebook';
    }

    interface GraphPageNode {
      id?: string;
      name?: string;
      picture?: { data?: { url?: string } };
      access_token?: string;
    }

    const channelMap = new Map<string, DetectedChannel>();
    const addPageChannel = (page: GraphPageNode) => {
      if (!page?.id || !page?.name) return;
      const existing = channelMap.get(page.id);
      const nextToken = page.access_token || userToken;
      // Preserve an existing Page Access Token if already discovered
      if (existing && existing.accessToken !== userToken && !page.access_token) return;
      channelMap.set(page.id, {
        id: page.id,
        name: page.name,
        avatarUrl: page.picture?.data?.url || existing?.avatarUrl || '',
        accessToken: nextToken,
        platform: 'facebook',
      });
    };

    try {
      const pagesUrl = `https://graph.facebook.com/v20.0/me/accounts?fields=id,name,picture.type(large),access_token&access_token=${encodeURIComponent(
        userToken
      )}`;
      const pagesRes = await fetch(pagesUrl);
      const pagesData = await pagesRes.json();

      if (pagesData && Array.isArray(pagesData.data)) {
        pagesData.data.forEach(addPageChannel);
      }
    } catch (e) {
      console.warn('Error fetching /me/accounts for Facebook:', e);
    }

    // 3b. Business Portfolio Asset Discovery (exercises business_management permission cleanly)
    try {
      const bizUrl = `https://graph.facebook.com/v20.0/me/businesses?fields=id,name,owned_pages{id,name,picture.type(large),access_token},client_pages{id,name,picture.type(large),access_token}&access_token=${encodeURIComponent(
        userToken
      )}`;
      const bizRes = await fetch(bizUrl);
      const bizData = await bizRes.json();

      if (bizData && Array.isArray(bizData.data)) {
        for (const biz of bizData.data) {
          if (Array.isArray(biz?.owned_pages?.data)) {
            biz.owned_pages.data.forEach(addPageChannel);
          }
          if (Array.isArray(biz?.client_pages?.data)) {
            biz.client_pages.data.forEach(addPageChannel);
          }
        }
      }
    } catch (e) {
      console.warn('Notice querying /me/businesses for Business Portfolio pages:', e);
    }

    const detectedChannels: DetectedChannel[] = Array.from(channelMap.values());

    // 4. Fallback to configured target Page if accounts list was empty
    const targetPageId = process.env.FACEBOOK_PAGE_ID || '868941086292404';
    if (detectedChannels.length === 0 && targetPageId) {
      try {
        const pRes = await fetch(
          `https://graph.facebook.com/v20.0/${targetPageId}?fields=id,name,picture.type(large),access_token&access_token=${encodeURIComponent(
            userToken
          )}`
        );
        const pData = await pRes.json();
        if (pData.id && pData.name) {
          detectedChannels.push({
            id: pData.id,
            name: pData.name,
            avatarUrl: pData.picture?.data?.url || '',
            accessToken: pData.access_token || userToken,
            platform: 'facebook',
          });
        }
      } catch (e) {
        console.warn('Target page direct check error:', e);
      }
    }

    // 5. Final fallback with verified server token if no user pages found yet
    if (detectedChannels.length === 0 && process.env.FACEBOOK_PAGE_ACCESS_TOKEN) {
      let pageAvatar = '';
      try {
        const picRes = await fetch(
          `https://graph.facebook.com/v20.0/${targetPageId}/picture?type=large&redirect=false&access_token=${encodeURIComponent(
            process.env.FACEBOOK_PAGE_ACCESS_TOKEN
          )}`
        );
        const picData = await picRes.json();
        if (picData?.data?.url) {
          pageAvatar = picData.data.url;
        }
      } catch (e) {
        console.warn('Could not fetch server page picture:', e);
      }

      detectedChannels.push({
        id: targetPageId,
        name: process.env.FACEBOOK_PAGE_NAME || 'U NOS Digital marketing',
        avatarUrl: pageAvatar || `https://graph.facebook.com/${targetPageId}/picture?type=large`,
        accessToken: process.env.FACEBOOK_PAGE_ACCESS_TOKEN,
        platform: 'facebook',
      });
    }

    // 6. Direct Supabase Persistence: Enforce channel quota before saving new Facebook pages
    let savedCount = 0;
    let lastLimitBlock: { limit?: number; current?: number; planId?: string } | null = null;
    let lastSaveError = '';
    const savedChannels: DetectedChannel[] = [];

    for (const ch of detectedChannels) {
      const cleanUsername = (ch.name || 'facebook_page').toLowerCase().replace(/\s+/g, '_');
      const accountId = `fb_${ch.id}`;
      const pageAvatar =
        ch.avatarUrl ||
        `https://graph.facebook.com/${ch.id}/picture?type=large` ||
        `https://ui-avatars.com/api/?name=${encodeURIComponent(ch.name || 'Facebook Page')}&background=1877F2&color=fff&size=256&bold=true`;

      const fbAcc: SocialAccount = {
        id: accountId,
        userId: userId || undefined,
        platform: 'facebook',
        username: cleanUsername,
        displayName: ch.name,
        avatarUrl: pageAvatar,
        accountType: 'page',
        status: 'connected',
        followersCount: 0,
        externalId: ch.id,
        accessToken: ch.accessToken,
        pageId: ch.id,
      };

      const saveRes = await DatabaseService.saveAccount(fbAcc, userId, workspaceId);
      if (saveRes.success) {
        savedCount++;
        savedChannels.push(ch);
        if (pageAvatar && !pageAvatar.includes('supabase.co/storage')) {
          mirrorAvatarToPermanentStorage(accountId, pageAvatar).catch((err) => {
            console.warn('[FacebookOAuth] Background avatar mirror notice:', err);
          });
        }
      } else if (saveRes.limitReached) {
        lastLimitBlock = {
          limit: saveRes.limit,
          current: saveRes.current,
          planId: saveRes.planId,
        };
      } else if (saveRes.message) {
        lastSaveError = saveRes.message;
      }
    }

    if (savedCount === 0) {
      if (lastLimitBlock) {
        return makeRedirect({
          limit_reached: 'true',
          platform: 'facebook',
          limit: String(lastLimitBlock.limit || 3),
          current: String(lastLimitBlock.current || 3),
          plan_id: lastLimitBlock.planId || 'free',
        });
      }
      return makeRedirect({
        error: lastSaveError || 'Unable to save Facebook Page to your workspace. Please sign in and try again.',
      });
    }

    const firstChannel = savedChannels[0] || detectedChannels[0];

    // Redirect to Connections tab with discovered Facebook accounts
    return makeRedirect({
      fb_connect_success: 'true',
      platform: 'facebook',
      connected_account_name: firstChannel ? firstChannel.name : 'Facebook Page',
      connected_account_avatar: firstChannel ? firstChannel.avatarUrl : '',
      discovered_pages: JSON.stringify(savedChannels.length > 0 ? savedChannels : detectedChannels),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to complete Facebook OAuth flow';
    return makeRedirect({ error: msg });
  }
}
