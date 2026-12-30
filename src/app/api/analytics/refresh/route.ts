import { NextRequest, NextResponse } from 'next/server';
import { DatabaseService, mapDbPostToPost, mapDbAccountToAccount, DEFAULT_WORKSPACE_ID } from '@/lib/db';
import { fetchAllMetricsForPost } from '@/lib/analytics';
import { getServerSupabaseClient } from '@/lib/publishGuard';
import { Post, SocialAccount } from '@/types/social';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { postId, workspaceId } = body;
    const authHeader = req.headers.get('authorization') || '';
    const jwt = authHeader.replace(/^Bearer\s+/i, '').trim() || undefined;
    const db = getServerSupabaseClient(jwt);

    if (!workspaceId && !postId) {
      return NextResponse.json(
        { error: 'workspaceId is required to refresh analytics' },
        { status: 400 }
      );
    }

    // 1. Resilient Account Loader: Query connected accounts strictly scoped to workspaceId
    let accounts: SocialAccount[] = [];
    if (db && workspaceId) {
      try {
        const { data: accRows } = await db
          .from('connected_accounts')
          .select('*')
          .eq('workspace_id', workspaceId);
        if (accRows && accRows.length > 0) {
          accounts = accRows.map(mapDbAccountToAccount);
        }
      } catch (accErr) {
        console.warn('[Analytics API] DB account query error:', accErr);
      }
    } else if (!db && workspaceId) {
      accounts = await DatabaseService.getAccounts(undefined, workspaceId);
    }

    // SCENARIO A: Refresh a Single Post
    if (postId) {
      let targetPost: Post | null = null;
      let effectiveWsId = workspaceId || DEFAULT_WORKSPACE_ID;

      if (db) {
        const { data: postRow, error } = await db
          .from('posts')
          .select('*')
          .eq('id', postId)
          .single();

        if (!error && postRow) {
          if (workspaceId && postRow.workspace_id && postRow.workspace_id !== workspaceId) {
            return NextResponse.json({ error: 'Unauthorized workspace access' }, { status: 403 });
          }
          targetPost = mapDbPostToPost(postRow);
          effectiveWsId = postRow.workspace_id || effectiveWsId;
        }
      }

      if (!targetPost && !db) {
        const cached = await DatabaseService.getPosts(undefined, effectiveWsId);
        targetPost = cached.find((p) => p.id === postId) || null;
      }

      if (!targetPost) {
        return NextResponse.json({ error: `Post #${postId} not found` }, { status: 404 });
      }

      if (targetPost.status !== 'published') {
        return NextResponse.json(
          { error: `Post #${postId} is not published yet (${targetPost.status})` },
          { status: 400 }
        );
      }

      // Fetch real-time analytics using official platform APIs
      const metricsMap = await fetchAllMetricsForPost(targetPost, accounts);

      // Persist to Supabase and cache
      const updatedPost = await DatabaseService.savePostAnalytics(
        targetPost.id,
        metricsMap,
        effectiveWsId
      );

      return NextResponse.json({
        success: true,
        postId: targetPost.id,
        analytics: metricsMap,
        refreshedPost: updatedPost || targetPost,
      });
    }

    // SCENARIO B: Refresh All Published Posts in Workspace
    const effectiveWsId = workspaceId;
    if (!effectiveWsId) {
      return NextResponse.json({ success: true, updatedCount: 0, analytics: {}, refreshedPosts: [] });
    }
    let publishedPosts: Post[] = [];

    if (db) {
      try {
        const { data: postRows } = await db
          .from('posts')
          .select('*')
          .eq('status', 'published')
          .eq('workspace_id', effectiveWsId)
          .order('published_at', { ascending: false });

        if (postRows && postRows.length > 0) {
          publishedPosts = postRows.map(mapDbPostToPost);
        }
      } catch (pErr) {
        console.warn('[Analytics API] DB post query error:', pErr);
      }
    } else {
      const cachedPosts = await DatabaseService.getPosts(undefined, effectiveWsId);
      publishedPosts = cachedPosts.filter(
        (p) => p.status === 'published' && p.results && Object.keys(p.results).length > 0
      );
    }

    // Limit to latest 25 published posts for responsive rate-limit-safe execution
    const targetPosts = publishedPosts.slice(0, 25);
    const updatedResultsMap: Record<string, any> = {};
    const refreshedPostsList: Post[] = [];

    for (const post of targetPosts) {
      try {
        const metricsMap = await fetchAllMetricsForPost(post, accounts);
        const updatedPost = await DatabaseService.savePostAnalytics(
          post.id,
          metricsMap,
          post.workspaceId || effectiveWsId
        );
        updatedResultsMap[post.id] = metricsMap;
        if (updatedPost) {
          refreshedPostsList.push(updatedPost);
        }
      } catch (postErr) {
        console.warn(`[Analytics API] Error fetching metrics for post #${post.id}:`, postErr);
      }
    }

    // If some published posts weren't updated in this batch, retain them so frontend list is complete
    const updatedPostIds = new Set(refreshedPostsList.map((p) => p.id));
    for (const post of publishedPosts) {
      if (!updatedPostIds.has(post.id)) {
        refreshedPostsList.push(post);
      }
    }

    return NextResponse.json({
      success: true,
      updatedCount: Object.keys(updatedResultsMap).length,
      analytics: updatedResultsMap,
      refreshedPosts: refreshedPostsList,
    });
  } catch (err: any) {
    console.error('[API /api/analytics/refresh] Error:', err);
    return NextResponse.json(
      { error: err?.message || 'Failed to refresh post analytics' },
      { status: 500 }
    );
  }
}
