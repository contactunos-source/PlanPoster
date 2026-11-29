import { NextRequest, NextResponse } from 'next/server';

/**
 * Dedicated Instagram OAuth Route.
 * Completely isolated from Facebook OAuth to prevent any cross-linking or shared redirects.
 * 
 * Supports:
 * 1. Direct Instagram Login for Business (https://www.instagram.com/oauth/authorize)
 *    Used when INSTAGRAM_APP_ID is configured.
 * 2. Meta Graph API via Facebook Login (https://www.facebook.com/v20.0/dialog/oauth)
 *    Requests official Instagram publishing permissions.
 *
 * NOTE ON REDIRECT_URI:
 * Instagram OAuth strictly requires an HTTPS redirect URI matching the Meta App settings.
 * If running on HTTP localhost, it defaults to the registered HTTPS production domain
 * (https://planposter.vercel.app/api/auth/instagram/callback) and preserves the local origin
 * in state.returnUrl so the user returns seamlessly to their local dashboard after authorization.
 */
const META_GRAPH_IG_SCOPES = [
  'public_profile',
  'pages_show_list',
  'pages_read_engagement',
  'pages_manage_posts',
  'instagram_basic',
  'instagram_content_publish',
];

const DIRECT_IG_SCOPES = [
  'instagram_business_basic',
  'instagram_business_content_publish',
  'instagram_business_manage_insights',
];

const CORE_DIRECT_IG_SCOPES = [
  'instagram_business_basic',
  'instagram_business_content_publish',
];

export async function GET(req: NextRequest) {
  const fbAppId = process.env.FACEBOOK_APP_ID || process.env.NEXT_PUBLIC_FACEBOOK_APP_ID || '';
  const igAppId = process.env.INSTAGRAM_APP_ID || process.env.NEXT_PUBLIC_INSTAGRAM_APP_ID || '2116988269210142';
  const workspaceId = req.nextUrl.searchParams.get('workspace_id') || '';
  const userId = req.nextUrl.searchParams.get('user_id') || '';
  const requestedMode = req.nextUrl.searchParams.get('mode'); // 'direct' | 'facebook'
  const scopeMode = req.nextUrl.searchParams.get('scope_mode') === 'core' ? 'core' : 'full';

  // Detect incoming request host and protocol dynamically
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || '';
  const proto = req.headers.get('x-forwarded-proto') || (host && !host.includes('localhost') ? 'https' : 'http');
  const requestOrigin = host ? `${proto}://${host}` : req.nextUrl.origin;

  // Compute compliant canonical redirect URI
  let redirectUri = process.env.INSTAGRAM_REDIRECT_URI;
  if (!redirectUri) {
    if (requestOrigin.includes('planposter.com') || requestOrigin.includes('vercel.app')) {
      redirectUri = 'https://planposter.com/api/auth/instagram/callback';
    } else if (requestOrigin.startsWith('https://')) {
      redirectUri = `${requestOrigin}/api/auth/instagram/callback`;
    } else {
      const httpsBase =
        (process.env.APP_URL?.startsWith('https') && process.env.APP_URL) ||
        (process.env.NEXT_PUBLIC_APP_URL?.startsWith('https') && process.env.NEXT_PUBLIC_APP_URL) ||
        'https://planposter.com';
      redirectUri = `${httpsBase}/api/auth/instagram/callback`;
    }
  }

  // Always use direct Instagram OAuth (instagram.com) with clean Allow/Cancel dialog matching Buffer
  // unless explicitly requested via Facebook
  const useDirect = requestedMode !== 'facebook';

  if (useDirect) {
    const activeDirectScopes = scopeMode === 'core' ? CORE_DIRECT_IG_SCOPES : DIRECT_IG_SCOPES;
    const stateObj = {
      workspaceId,
      userId,
      platform: 'instagram',
      mode: 'direct',
      scopeMode,
      returnUrl: requestOrigin,
      usedRedirectUri: redirectUri,
    };
    const state = encodeURIComponent(JSON.stringify(stateObj));
    const scopes = activeDirectScopes.join(',');

    const directUrl = `https://www.instagram.com/oauth/authorize?enable_fb_login=0&client_id=${encodeURIComponent(
      igAppId
    )}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=${encodeURIComponent(
      scopes
    )}&response_type=code&state=${state}`;

    return NextResponse.redirect(directUrl);
  }

  // Fallback to Meta Graph API via Facebook Login dialog if requested
  const scopes = META_GRAPH_IG_SCOPES.join(',');
  const stateObj = {
    workspaceId,
    userId,
    platform: 'instagram',
    mode: 'facebook',
    returnUrl: requestOrigin,
    usedRedirectUri: redirectUri,
  };
  const state = encodeURIComponent(JSON.stringify(stateObj));

  const igAuthUrl = `https://www.facebook.com/v20.0/dialog/oauth?client_id=${encodeURIComponent(
    fbAppId
  )}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=${encodeURIComponent(
    scopes
  )}&state=${state}&response_type=code&auth_type=rerequest`;

  return NextResponse.redirect(igAuthUrl);
}
