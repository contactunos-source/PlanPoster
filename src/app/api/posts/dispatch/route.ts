import { NextRequest, NextResponse } from 'next/server';
import { dispatchPostOnServer, dispatchDuePostsOnServer } from '@/lib/serverPublisher';
import { mapDbPostToPost } from '@/lib/db';

export const maxDuration = 60;

/**
 * Durable Server-Side Post Dispatcher
 * Executes multi-platform publishing directly on the server and persists incremental results to Supabase,
 * so refreshing or closing the browser tab after triggering a post never leaves it stranded in 'publishing'.
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      postId?: string;
      force?: boolean;
      ignoreScheduleTime?: boolean;
      sweepDue?: boolean;
    };

    if (body.postId && typeof body.postId === 'string') {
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
