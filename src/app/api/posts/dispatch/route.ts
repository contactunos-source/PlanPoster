import { NextRequest, NextResponse } from 'next/server';
import { dispatchPostOnServer, dispatchDuePostsOnServer } from '@/lib/serverPublisher';
import { mapDbPostToPost } from '@/lib/db';
import {
  authenticateApiRequest,
  enforceServerPublishQuota,
  getServerSupabaseClient,
  resolveAndAuthorizeWorkspace,
} from '@/lib/publishGuard';

export const maxDuration = 60;

/**
 * Durable Server-Side Post Dispatcher
 * Executes multi-platform publishing directly on the server and persists incremental results to Supabase,
 * so refreshing or closing the browser tab after triggering a post never leaves it stranded in 'publishing'.
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateApiRequest(req);
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }

    const body = (await req.json().catch(() => ({}))) as {
      postId?: string;
      force?: boolean;
      ignoreScheduleTime?: boolean;
      sweepDue?: boolean;
    };

    if (body.postId && typeof body.postId === 'string') {
      const client = getServerSupabaseClient();
      if (!client) {
        return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 500 });
      }

      const { data: postRow, error: postErr } = await client
        .from('posts')
        .select('id, workspace_id, status, scheduled_for, published_at, created_at')
        .eq('id', body.postId)
        .maybeSingle();

      if (postErr || !postRow) {
        return NextResponse.json(
          { success: false, reason: 'post_not_found', error: 'Post not found' },
          { status: 404 }
        );
      }

      const wsAuth = await resolveAndAuthorizeWorkspace(auth, postRow.workspace_id);
      if (!wsAuth.ok) {
        return NextResponse.json({ success: false, error: wsAuth.error }, { status: wsAuth.status });
      }

      // Enforce strict 10-post Free allowance on server before dispatching unless post is already published
      if (postRow.status !== 'published') {
        const quotaCheck = await enforceServerPublishQuota({
          ownerUserId: wsAuth.ownerUserId,
          email: auth.email,
          workspaceId: postRow.workspace_id,
          postId: postRow.id,
          actionType: 'publish',
          targetDate: postRow.published_at || postRow.scheduled_for || postRow.created_at,
        });

        if (!quotaCheck.allowed) {
          return NextResponse.json(
            {
              success: false,
              executed: false,
              reason: 'monthly_post_limit_reached',
              error: quotaCheck.reason,
              quota: {
                planId: quotaCheck.planId,
                usedCount: quotaCheck.usedCount,
                limit: quotaCheck.limit,
                remaining: quotaCheck.remaining,
                signature: quotaCheck.signature,
                issuedAt: quotaCheck.issuedAt,
              },
            },
            { status: quotaCheck.status || 403 }
          );
        }
      }

      const result = await dispatchPostOnServer(body.postId, {
        force: Boolean(body.force),
        ignoreScheduleTime: body.ignoreScheduleTime ?? Boolean(body.force),
      });

      return NextResponse.json(
        {
          ...result,
          mappedPost: result.post ? mapDbPostToPost(result.post) : undefined,
        },
        { status: result.reason === 'post_not_found' ? 404 : 200 }
      );
    }

    if (body.sweepDue) {
      if (!auth.isOwner && !auth.isInternal) {
        return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
      }
      const sweep = await dispatchDuePostsOnServer();
      return NextResponse.json(sweep);
    }

    return NextResponse.json(
      { success: false, error: 'Missing postId or sweepDue flag' },
      { status: 400 }
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Server post dispatch failed';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
