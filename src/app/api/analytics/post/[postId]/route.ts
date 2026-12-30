import { NextRequest, NextResponse } from 'next/server';
import { DatabaseService, mapDbPostToPost, mapDbAccountToAccount } from '@/lib/db';
import { fetchAllMetricsForPost } from '@/lib/analytics';
import { getServerSupabaseClient } from '@/lib/publishGuard';
import { Post, SocialAccount } from '@/types/social';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ postId: string }> }
) {
  try {
    const { postId } = await params;
    const url = new URL(req.url);
    const workspaceIdParam = url.searchParams.get('workspaceId');
    const refresh = url.searchParams.get('refresh') === 'true';
    const authHeader = req.headers.get('authorization') || '';
    const jwt = authHeader.replace(/^Bearer\s+/i, '').trim() || undefined;
    const db = getServerSupabaseClient(jwt);

    let targetPost: Post | null = null;
    let effectiveWsId = workspaceIdParam || '';

    if (db) {
      const { data: postRow } = await db
        .from('posts')
        .select('*')
        .eq('id', postId)
        .single();

      if (postRow) {
        if (workspaceIdParam && postRow.workspace_id && postRow.workspace_id !== workspaceIdParam) {
          return NextResponse.json({ error: 'Unauthorized workspace access' }, { status: 403 });
        }
        targetPost = mapDbPostToPost(postRow);
        effectiveWsId = postRow.workspace_id || effectiveWsId;
      }
    } else if (effectiveWsId) {
      const cached = await DatabaseService.getPosts(undefined, effectiveWsId);
      targetPost = cached.find((p) => p.id === postId) || null;
    }

    if (!targetPost) {
      return NextResponse.json({ error: `Post #${postId} not found` }, { status: 404 });
    }

    if (refresh && targetPost.status === 'published') {
      let accounts: SocialAccount[] = [];
      if (db) {
        const { data: dbAccs } = await db
          .from('connected_accounts')
          .select('*')
          .eq('workspace_id', effectiveWsId);
        if (dbAccs && dbAccs.length > 0) {
          accounts = dbAccs.map(mapDbAccountToAccount);
        }
      } else {
        accounts = await DatabaseService.getAccounts(undefined, effectiveWsId);
      }

      const metricsMap = await fetchAllMetricsForPost(targetPost, accounts);
      const updatedPost = await DatabaseService.savePostAnalytics(targetPost.id, metricsMap, effectiveWsId);
      return NextResponse.json({
        success: true,
        postId,
        analytics: metricsMap,
        refreshedPost: updatedPost || targetPost,
      });
    }

    // Return existing analytics
    const analytics = targetPost.analytics || Object.fromEntries(
      Object.entries(targetPost.results || {})
        .filter(([, r]) => r?.analytics)
        .map(([k, r]) => [k, r.analytics])
    );

    return NextResponse.json({
      success: true,
      postId,
      analytics,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to fetch analytics for post' },
      { status: 500 }
    );
  }
}
