import { NextRequest, NextResponse } from 'next/server';
import { dispatchDuePostsOnServer } from '@/lib/serverPublisher';

export const maxDuration = 60;

/**
 * Scheduled Publishing Cron Worker
 * Triggered by Supabase pg_cron, external cron, or internal scheduler.
 * Finds all scheduled posts due for publishing AND recovers stale 'publishing' locks safely.
 */
async function handlePublishCron(req: NextRequest) {
  try {
    const cronSecret = process.env.CRON_SECRET;
    if (cronSecret) {
      const authHeader = req.headers.get('authorization') || '';
      const url = new URL(req.url);
      const queryKey = url.searchParams.get('key') || '';
      const isAuthorized = authHeader === `Bearer ${cronSecret}` || queryKey === cronSecret;

      if (!isAuthorized) {
        return NextResponse.json({ error: 'Unauthorized: Invalid CRON_SECRET' }, { status: 401 });
      }
    }

    const result = await dispatchDuePostsOnServer({ maxPosts: 10 });
    return NextResponse.json(result, { status: 200 });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Cron execution failed';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  return handlePublishCron(req);
}

export async function POST(req: NextRequest) {
  return handlePublishCron(req);
}
