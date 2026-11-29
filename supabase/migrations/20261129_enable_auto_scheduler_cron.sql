-- ==============================================================================
-- PLANPOSTER MIGRATION: Enable 24/7 Server-Side pg_cron + pg_net Auto-Scheduler
-- & Partial Indexes for Fast Due-Post and Stale-Publishing Recovery
-- ==============================================================================

-- 1. Enable required extensions for HTTP-backed PostgreSQL cron jobs
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- 2. Partial indexes for O(1) due post scans and stale 'publishing' recovery
CREATE INDEX IF NOT EXISTS idx_posts_due_scheduled
  ON public.posts (scheduled_for)
  WHERE status = 'scheduled';

CREATE INDEX IF NOT EXISTS idx_posts_publishing_stale
  ON public.posts (updated_at)
  WHERE status = 'publishing';

-- 3. Register idempotent 1-minute cron sweep hitting /api/cron/publish only when work exists
DO $$
BEGIN
  PERFORM cron.unschedule('planposter-auto-publish-every-minute');
EXCEPTION
  WHEN OTHERS THEN
    NULL;
END $$;

SELECT cron.schedule(
  'planposter-auto-publish-every-minute',
  '* * * * *',
  $$
  SELECT net.http_post(
    url := 'https://planposter.com/api/cron/publish',
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := '{"source": "supabase_pg_cron"}'::jsonb,
    timeout_milliseconds := 55000
  )
  WHERE EXISTS (
    SELECT 1 FROM public.posts
    WHERE (status = 'scheduled' AND scheduled_for <= now())
       OR (status = 'publishing' AND updated_at <= now() - interval '90 seconds')
  );
  $$
);
