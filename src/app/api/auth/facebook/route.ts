import { NextRequest, NextResponse } from 'next/server';

/**
 * Official Meta OAuth Scopes for Facebook Pages, Business Portfolios & Insights:
 * - public_profile: Basic profile identity
 * - email: User account email address
 * - pages_show_list: Discovers all Facebook Pages the user manages
 * - pages_read_engagement: Reads Page engagement, published status, and verification
 * - pages_manage_posts: Creates, manages, and publishes content, reels, and photos
 * - read_insights: Reads Facebook Page & post/video performance insights
 * - business_management: Discovers Facebook Pages owned inside Meta Business Portfolios
 */
const FULL_FACEBOOK_SCOPES = [
  'public_profile',
  'email',
  'pages_show_list',
  'pages_read_engagement',
  'pages_manage_posts',
  'read_insights',
  'business_management',
];

const CORE_FACEBOOK_SCOPES = [
  'public_profile',
  'email',
  'pages_show_list',
  'pages_read_engagement',
  'pages_manage_posts',
  'read_insights',
  'business_management',
];

export async function GET(req: NextRequest) {
  const appId = process.env.FACEBOOK_APP_ID || process.env.NEXT_PUBLIC_FACEBOOK_APP_ID;
  const scopeMode = req.nextUrl.searchParams.get('scope_mode') === 'core' ? 'core' : 'full';
  const activeScopes = scopeMode === 'core' ? CORE_FACEBOOK_SCOPES : FULL_FACEBOOK_SCOPES;
  
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || '';
  const proto = req.headers.get('x-forwarded-proto') || (host && !host.includes('localhost') ? 'https' : 'http');
  const requestOrigin = host ? `${proto}://${host}` : req.nextUrl.origin;

  const isLocalhost = host.includes('localhost') || host.includes('127.0.0.1');
  const baseUrl = isLocalhost
    ? requestOrigin
    : (process.env.APP_URL ||
       process.env.NEXT_PUBLIC_APP_URL ||
       (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : requestOrigin));
  const redirectUri = `${baseUrl}/api/auth/facebook/callback`;
  const workspaceId = req.nextUrl.searchParams.get('workspace_id') || '';
  const userId = req.nextUrl.searchParams.get('user_id') || '';

  if (!appId) {
    return NextResponse.redirect(
      `${baseUrl}/dashboard?tab=connections&error=${encodeURIComponent(
        'Please configure FACEBOOK_APP_ID in your environment variables to enable Facebook Login.'
      )}`
    );
  }

  const scopes = activeScopes.join(',');

  const stateObj = {
    workspaceId,
    userId,
    platform: 'facebook',
    scopeMode,
    returnUrl: requestOrigin,
    usedRedirectUri: redirectUri,
  };
  const state = encodeURIComponent(JSON.stringify(stateObj));

  // auth_type=rerequest forces Meta to always display the complete permissions review dialog
  const fbAuthUrl = `https://www.facebook.com/v20.0/dialog/oauth?client_id=${encodeURIComponent(
    appId
  )}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=${encodeURIComponent(
    scopes
  )}&state=${state}&response_type=code&auth_type=rerequest`;

  return NextResponse.redirect(fbAuthUrl);
}
