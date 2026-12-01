import { NextRequest, NextResponse } from 'next/server';
import { SubscriptionService, OFFICIAL_PLANS, FREE_MONTHLY_POST_LIMIT } from '@/lib/subscription';
import { DatabaseService } from '@/lib/db';
import { authenticateApiRequest, resolveAndAuthorizeWorkspace } from '@/lib/publishGuard';
import { signQuotaPayload } from '@/lib/encryption';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = req.nextUrl;
    const reqUserId = searchParams.get('userId') || '';
    const reqWorkspaceId = searchParams.get('workspaceId') || '';

    const auth = await authenticateApiRequest(req);
    if (!auth.ok && reqUserId !== 'usr_guest_demo') {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }

    // Never allow spoofing another user's ID or email from query parameters
    const userId = auth.ok && auth.userId ? auth.userId : reqUserId === 'usr_guest_demo' ? 'usr_guest_demo' : '';
    const email = auth.ok && auth.email ? auth.email : '';
    if (!userId) {
      return NextResponse.json({ success: false, error: 'Verified user session is required' }, { status: 401 });
    }

    let workspaceId = '';
    if (auth.ok) {
      const wsCheck = await resolveAndAuthorizeWorkspace(auth, reqWorkspaceId || null);
      if (!wsCheck.ok) {
        return NextResponse.json({ success: false, error: wsCheck.error }, { status: wsCheck.status });
      }
      workspaceId = wsCheck.workspaceId || '';
    }

    const subscription = await SubscriptionService.getUserSubscription(userId, email);
    const accounts = await DatabaseService.getAccounts(userId, workspaceId);
    const posts = await DatabaseService.getPosts(userId, workspaceId);
    const transactions = await SubscriptionService.getUserTransactions(userId, email);

    const connectedChannelsCount = accounts.filter(
      (a) => a.status === 'connected' || !a.status
    ).length;

    const scheduledPosts = posts.filter((p) => p.status === 'scheduled');
    const scheduledPostsCount = scheduledPosts.length;

    // Fetch committed usage ledger post IDs for the current calendar month (failed posts excluded)
    const { monthKey: currentMonthKey } = SubscriptionService.getMonthWindow(new Date());
    const ledgerPostIds = await DatabaseService.getLedgerPostIds(currentMonthKey, userId, workspaceId);

    // Calculate monthly post usage for current calendar month
    const monthlyUsage = SubscriptionService.calculateMonthlyUsage(
      posts,
      accounts,
      subscription.planId,
      {
        userId,
        ledgerPostIds,
      }
    );

    const planConfig = OFFICIAL_PLANS[subscription.planId] || OFFICIAL_PLANS.free;
    const channelLimit = subscription.channelsLimit || subscription.channelsCount || planConfig.channelsLimit;
    const canConnectMore = connectedChannelsCount < channelLimit;

    // Breakdown per channel for UI
    const channelUsage: Record<string, { name: string; platform: string; scheduledCount: number; limit: number }> = {};
    for (const acc of accounts) {
      const count = scheduledPosts.filter((p) => (p.targetAccountIds || []).includes(acc.id)).length;
      channelUsage[acc.id] = {
        name: acc.displayName || acc.username,
        platform: acc.platform,
        scheduledCount: count,
        limit: planConfig.monthlyPostsLimit,
      };
    }

    const issuedAt = Date.now();
    const signature = signQuotaPayload({
      userId,
      monthKey: currentMonthKey,
      usedCount: monthlyUsage.totalPostsUsed,
      limit: monthlyUsage.totalPostsLimit,
      planId: subscription.planId,
      issuedAt,
    });

    return NextResponse.json({
      success: true,
      subscription,
      planConfig,
      transactions,
      usage: {
        channels: {
          connected: connectedChannelsCount,
          limit: channelLimit,
          canConnectMore,
        },
        monthlyPosts: {
          totalUsed: monthlyUsage.totalPostsUsed,
          totalLimit: monthlyUsage.totalPostsLimit, // 10 for Free, -1 for paid plans
          remaining:
            monthlyUsage.remainingPosts ??
            Math.max(0, (monthlyUsage.totalPostsLimit === -1 ? 999999 : FREE_MONTHLY_POST_LIMIT) - monthlyUsage.totalPostsUsed),
          monthLabel: monthlyUsage.monthLabel,
          resetsAt: monthlyUsage.resetsAt,
          isLimitReached: monthlyUsage.isLimitReached,
          byChannel: monthlyUsage.accounts,
          burnedPostIds: Array.from(ledgerPostIds),
          signature,
          issuedAt,
        },
        scheduledPosts: {
          total: scheduledPostsCount,
          limit: planConfig.monthlyPostsLimit,
          byChannel: channelUsage,
        },
      },
    });
  } catch (err: unknown) {
    const digestErr = err as { digest?: string; message?: string };
    if (digestErr?.digest?.startsWith('NEXT_')) throw err;
    console.error('[BillingSubscriptionAPI] Error:', err);
    return NextResponse.json(
      { success: false, error: digestErr?.message || 'Failed to fetch subscription' },
      { status: 500 }
    );
  }
}
