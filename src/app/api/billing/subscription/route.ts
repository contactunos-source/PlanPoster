import { NextRequest, NextResponse } from 'next/server';
import { SubscriptionService, OFFICIAL_PLANS } from '@/lib/subscription';
import { DatabaseService } from '@/lib/db';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = req.nextUrl;
    const userId = searchParams.get('userId') || '';
    const email = searchParams.get('email') || '';
    const workspaceId = searchParams.get('workspaceId') || '';

    if (!userId && !email) {
      return NextResponse.json(
        { success: false, error: 'userId or email is required' },
        { status: 400 }
      );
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

    // Fetch immutable usage ledger post IDs for the current calendar month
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
          totalLimit: monthlyUsage.totalPostsLimit, // 30 for Free, -1 for paid plans
          remaining: monthlyUsage.remainingPosts ?? Math.max(0, (monthlyUsage.totalPostsLimit === -1 ? 999999 : 30) - monthlyUsage.totalPostsUsed),
          monthLabel: monthlyUsage.monthLabel,
          resetsAt: monthlyUsage.resetsAt,
          isLimitReached: monthlyUsage.isLimitReached,
          byChannel: monthlyUsage.accounts,
          burnedPostIds: Array.from(ledgerPostIds),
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
