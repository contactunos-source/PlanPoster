import { NextRequest, NextResponse } from 'next/server';
import { authenticateApiRequest } from '@/lib/publishGuard';

export async function GET(req: NextRequest) {
  const auth = await authenticateApiRequest(req);
  const isVerifiedOwner = auth.ok && auth.isOwner;
  const envToken = isVerifiedOwner ? (process.env.FACEBOOK_PAGE_ACCESS_TOKEN || '') : '';
  const envPageId = isVerifiedOwner ? (process.env.FACEBOOK_PAGE_ID || '') : '';
  const envAppId = process.env.NEXT_PUBLIC_FACEBOOK_APP_ID || '';

  return NextResponse.json({
    hasEnvToken: Boolean(envToken),
    envPageId: envPageId || null,
    envAppId: envAppId || null,
  });
}
