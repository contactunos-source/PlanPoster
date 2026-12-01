import { NextRequest, NextResponse } from 'next/server';
import { SubscriptionService } from '@/lib/subscription';
import { DatabaseService } from '@/lib/db';
import { authenticateApiRequest, resolveAndAuthorizeWorkspace } from '@/lib/publishGuard';
import { signQuotaPayload } from '@/lib/encryption';
import { FREE_MONTHLY_POST_LIMIT } from '@/lib/pricing-config';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const auth = await authenticateApiRequest(req);

    if (!auth.ok && body.userId !== 'usr_guest_demo') {
      return NextResponse.json({ allowed: false, error: auth.error }, { status: auth.status });
    }

    const verifiedUserId = auth.ok && auth.userId ? auth.userId : (body.userId === 'usr_guest_demo' ? 'usr_guest_demo' : '');
    const verifiedEmail = auth.ok && auth.email ? auth.email : '';
    const requestedWsId = typeof body.workspaceId === 'string' ? body.workspaceId : '';

    let authorizedWsId = '';
    if (auth.ok) {
      const wsCheck = await resolveAndAuthorizeWorkspace(auth, requestedWsId || null);
      if (!wsCheck.ok) {
        return NextResponse.json({ allowed: false, error: wsCheck.error }, { status: wsCheck.status });
      }
      authorizedWsId = wsCheck.workspaceId || '';
    }

    const {
      targetAccountIds = [],
      scheduledFor,
      excludePostId,
    } = body;

    if (!Array.isArray(targetAccountIds) || targetAccountIds.length === 0) {
      return NextResponse.json(
        { allowed: false, error: 'targetAccountIds is required' },
        { status: 400 }
      );
    }

    const accounts = await DatabaseService.getAccounts(verifiedUserId, authorizedWsId);
    const existingPosts = await DatabaseService.getPosts(verifiedUserId, authorizedWsId);
    const targetDate = scheduledFor ? new Date(scheduledFor) : new Date();
    const { monthKey } = SubscriptionService.getMonthWindow(
      isNaN(targetDate.getTime()) ? new Date() : targetDate
    );
    const ledgerPostIds = verifiedUserId
      ? await DatabaseService.getLedgerPostIds(monthKey, verifiedUserId, authorizedWsId)
      : new Set<string>();

    const check = await SubscriptionService.checkCanPublishOrSchedulePosts({
      userId: verifiedUserId,
      email: verifiedEmail,
      targetAccountIds,
      existingPosts,
      accounts,
      excludePostId,
      scheduledFor,
      ledgerPostIds,
    });

    const issuedAt = Date.now();
    const signature = signQuotaPayload({
      userId: verifiedUserId,
      monthKey,
      usedCount: check.usageSummary.totalPostsUsed,
      limit: check.planId === 'free' ? FREE_MONTHLY_POST_LIMIT : -1,
      planId: check.planId,
      issuedAt,
    });

    if (!check.allowed) {
      return NextResponse.json(
        {
          allowed: false,
          reason: check.reason,
          blockedAccounts: check.blockedAccounts,
          usageSummary: check.usageSummary,
          planId: check.planId,
          signature,
          issuedAt,
        },
        { status: 403 }
      );
    }

    return NextResponse.json({
      allowed: true,
      blockedAccounts: [],
      allowedAccountIds: check.allowedAccountIds,
      usageSummary: check.usageSummary,
      planId: check.planId,
      signature,
      issuedAt,
    });
  } catch (err: unknown) {
    console.error('[CheckLimitsAPI] Error:', err);
    const msg = err instanceof Error ? err.message : 'Failed to check limits';
    return NextResponse.json(
      { allowed: false, error: msg },
      { status: 500 }
    );
  }
}
