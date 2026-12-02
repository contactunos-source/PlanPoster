-- ==============================================================================
-- PLANPOSTER MIGRATION: Genuine Real-Time Growth, Engagement & Cohort Telemetry
-- 100% organic metrics sourced from Supabase Auth, profiles, sessions, posts & billing
-- ==============================================================================

-- 1. Daily Per-User Active Sessions & Real Engagement Duration
CREATE TABLE IF NOT EXISTS public.user_telemetry_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  activity_date DATE NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Kolkata')::date),
  session_id TEXT NOT NULL,
  device_id TEXT,
  device_category TEXT DEFAULT 'desktop',
  browser TEXT DEFAULT 'Chrome',
  os TEXT DEFAULT 'Windows',
  active_seconds INT NOT NULL DEFAULT 0,
  heartbeat_count INT NOT NULL DEFAULT 1,
  events_count INT NOT NULL DEFAULT 0,
  last_path TEXT,
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_user_telemetry_session UNIQUE (user_id, activity_date, session_id)
);

CREATE INDEX IF NOT EXISTS idx_uts_activity_date ON public.user_telemetry_sessions (activity_date);
CREATE INDEX IF NOT EXISTS idx_uts_user_date ON public.user_telemetry_sessions (user_id, activity_date);

-- 2. Fine-Grained Organic Product Event Log
CREATE TABLE IF NOT EXISTS public.user_telemetry_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  session_id TEXT,
  event_type TEXT NOT NULL,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ute_created_at ON public.user_telemetry_events (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ute_user_created ON public.user_telemetry_events (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ute_event_type ON public.user_telemetry_events (event_type);

ALTER TABLE public.user_telemetry_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_telemetry_events ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'user_telemetry_sessions'
      AND policyname = 'Authenticated users read own telemetry sessions'
  ) THEN
    CREATE POLICY "Authenticated users read own telemetry sessions"
      ON public.user_telemetry_sessions
      FOR SELECT
      TO authenticated
      USING (user_id = (SELECT auth.uid())::text OR public.is_platform_owner_jwt());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'user_telemetry_events'
      AND policyname = 'Authenticated users read own telemetry events'
  ) THEN
    CREATE POLICY "Authenticated users read own telemetry events"
      ON public.user_telemetry_events
      FOR SELECT
      TO authenticated
      USING (user_id = (SELECT auth.uid())::text OR public.is_platform_owner_jwt());
  END IF;
END $$;

-- 3. Authenticated Real-Time Heartbeat & Event Recorder RPC
CREATE OR REPLACE FUNCTION public.record_user_heartbeat(
  p_user_id TEXT,
  p_session_id TEXT,
  p_device_id TEXT DEFAULT NULL,
  p_device_category TEXT DEFAULT 'desktop',
  p_browser TEXT DEFAULT 'Chrome',
  p_os TEXT DEFAULT 'Windows',
  p_delta_seconds INT DEFAULT 0,
  p_path TEXT DEFAULT NULL,
  p_event_type TEXT DEFAULT 'heartbeat',
  p_tz TEXT DEFAULT 'Asia/Kolkata',
  p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_auth_uid UUID := auth.uid();
  v_clean_user TEXT := NULLIF(trim(COALESCE(p_user_id, '')), '');
  v_clean_sess TEXT := NULLIF(trim(COALESCE(p_session_id, '')), '');
  v_tz TEXT := COALESCE(NULLIF(trim(COALESCE(p_tz, '')), ''), 'Asia/Kolkata');
  v_day DATE;
  v_delta INT := LEAST(90, GREATEST(0, COALESCE(p_delta_seconds, 0)));
  v_device_cat TEXT := LOWER(COALESCE(NULLIF(trim(p_device_category), ''), 'desktop'));
BEGIN
  IF v_clean_user IS NULL OR v_clean_sess IS NULL OR v_clean_user = 'usr_guest_demo' THEN
    RETURN jsonb_build_object('recorded', FALSE, 'reason', 'invalid_or_guest_user');
  END IF;

  IF v_auth_uid IS NOT NULL AND v_clean_user <> v_auth_uid::text THEN
    RETURN jsonb_build_object('recorded', FALSE, 'reason', 'unauthorized_user_mismatch');
  END IF;

  v_day := (now() AT TIME ZONE v_tz)::date;

  IF v_device_cat NOT IN ('desktop', 'mobile', 'tablet') THEN
    v_device_cat := 'desktop';
  END IF;

  INSERT INTO public.user_telemetry_sessions (
    user_id, activity_date, session_id, device_id, device_category, browser, os,
    active_seconds, heartbeat_count, events_count, last_path, first_seen_at, last_seen_at
  )
  VALUES (
    v_clean_user,
    v_day,
    v_clean_sess,
    NULLIF(trim(COALESCE(p_device_id, '')), ''),
    v_device_cat,
    COALESCE(NULLIF(trim(p_browser), ''), 'Chrome'),
    COALESCE(NULLIF(trim(p_os), ''), 'Windows'),
    v_delta,
    1,
    CASE WHEN COALESCE(p_event_type, '') <> '' AND p_event_type <> 'heartbeat' THEN 1 ELSE 0 END,
    p_path,
    now(),
    now()
  )
  ON CONFLICT (user_id, activity_date, session_id) DO UPDATE
  SET active_seconds = LEAST(86400, public.user_telemetry_sessions.active_seconds + v_delta),
      heartbeat_count = public.user_telemetry_sessions.heartbeat_count + 1,
      events_count = public.user_telemetry_sessions.events_count + CASE WHEN COALESCE(p_event_type, '') <> '' AND p_event_type <> 'heartbeat' THEN 1 ELSE 0 END,
      device_id = COALESCE(EXCLUDED.device_id, public.user_telemetry_sessions.device_id),
      device_category = EXCLUDED.device_category,
      browser = EXCLUDED.browser,
      os = EXCLUDED.os,
      last_path = COALESCE(EXCLUDED.last_path, public.user_telemetry_sessions.last_path),
      last_seen_at = now();

  IF COALESCE(p_event_type, '') <> '' AND p_event_type <> 'heartbeat' THEN
    INSERT INTO public.user_telemetry_events (user_id, session_id, event_type, metadata, created_at)
    VALUES (
      v_clean_user,
      v_clean_sess,
      p_event_type,
      COALESCE(p_metadata, '{}'::jsonb) || jsonb_build_object('path', p_path, 'device_category', v_device_cat),
      now()
    );
  END IF;

  UPDATE public.user_profiles
  SET last_active_at = now(),
      updated_at = now(),
      device_category = v_device_cat,
      browser = COALESCE(NULLIF(trim(p_browser), ''), browser),
      os = COALESCE(NULLIF(trim(p_os), ''), os)
  WHERE id = v_clean_user;

  RETURN jsonb_build_object('recorded', TRUE, 'activity_date', v_day, 'delta', v_delta);
END;
$$;

REVOKE ALL ON FUNCTION public.record_user_heartbeat(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INT, TEXT, TEXT, TEXT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_user_heartbeat(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INT, TEXT, TEXT, TEXT, JSONB) TO authenticated, anon, service_role;

-- 4. Automatic Triggers Recording Real Post & Channel Events Server-Side
CREATE OR REPLACE FUNCTION public.record_post_telemetry_event()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_owner_id TEXT;
  v_event_type TEXT;
  v_day DATE := (now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
  SELECT w.user_id::text INTO v_owner_id
  FROM public.workspaces w
  WHERE w.id = NEW.workspace_id;

  IF v_owner_id IS NULL OR v_owner_id = 'usr_guest_demo' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_event_type := CASE
      WHEN NEW.status = 'published' THEN 'post_published'
      WHEN NEW.status = 'partially_published' THEN 'post_partially_published'
      WHEN NEW.status = 'scheduled' THEN 'post_scheduled'
      ELSE 'post_created'
    END;
  ELSIF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status IN ('published', 'partially_published', 'scheduled', 'failed') THEN
      v_event_type := 'post_' || NEW.status;
    ELSE
      RETURN NEW;
    END IF;
  ELSE
    RETURN NEW;
  END IF;

  INSERT INTO public.user_telemetry_events (user_id, session_id, event_type, metadata, created_at)
  VALUES (
    v_owner_id,
    'srv_post_' || NEW.id,
    v_event_type,
    jsonb_build_object(
      'post_id', NEW.id,
      'workspace_id', NEW.workspace_id,
      'post_type', COALESCE(NEW.post_type, 'post'),
      'status', NEW.status,
      'channels_count', COALESCE(array_length(NEW.target_account_ids, 1), 0)
    ),
    now()
  );

  INSERT INTO public.user_telemetry_sessions (
    user_id, activity_date, session_id, events_count, last_path, first_seen_at, last_seen_at
  )
  VALUES (
    v_owner_id, v_day, 'srv_action_' || to_char(v_day, 'YYYYMMDD'), 1, '/api/posts', now(), now()
  )
  ON CONFLICT (user_id, activity_date, session_id) DO UPDATE
  SET events_count = public.user_telemetry_sessions.events_count + 1,
      last_seen_at = now();

  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_record_post_telemetry
  AFTER INSERT OR UPDATE ON public.posts
  FOR EACH ROW
  EXECUTE FUNCTION public.record_post_telemetry_event();

CREATE OR REPLACE FUNCTION public.record_channel_telemetry_event()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_owner_id TEXT;
  v_day DATE := (now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
  SELECT w.user_id::text INTO v_owner_id
  FROM public.workspaces w
  WHERE w.id = NEW.workspace_id;

  IF v_owner_id IS NULL OR v_owner_id = 'usr_guest_demo' THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.user_telemetry_events (user_id, session_id, event_type, metadata, created_at)
  VALUES (
    v_owner_id,
    'srv_ch_' || NEW.id,
    'channel_connected',
    jsonb_build_object(
      'account_id', NEW.id,
      'platform', NEW.platform,
      'workspace_id', NEW.workspace_id
    ),
    now()
  );

  INSERT INTO public.user_telemetry_sessions (
    user_id, activity_date, session_id, events_count, last_path, first_seen_at, last_seen_at
  )
  VALUES (
    v_owner_id, v_day, 'srv_action_' || to_char(v_day, 'YYYYMMDD'), 1, '/channels', now(), now()
  )
  ON CONFLICT (user_id, activity_date, session_id) DO UPDATE
  SET events_count = public.user_telemetry_sessions.events_count + 1,
      last_seen_at = now();

  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_record_channel_telemetry
  AFTER INSERT ON public.connected_accounts
  FOR EACH ROW
  EXECUTE FUNCTION public.record_channel_telemetry_event();

-- 5. Comprehensive 100% Organic Growth, Engagement & Cohort Retention RPC (pure CTEs)
CREATE OR REPLACE FUNCTION public.get_admin_growth_metrics(
  p_start_date DATE DEFAULT NULL,
  p_end_date DATE DEFAULT NULL,
  p_tz TEXT DEFAULT 'Asia/Kolkata'
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_tz TEXT := COALESCE(NULLIF(trim(COALESCE(p_tz, '')), ''), 'Asia/Kolkata');
  v_today DATE := (now() AT TIME ZONE v_tz)::date;
  v_earliest_signup DATE;
  v_start DATE;
  v_end DATE;
  v_result JSONB;
BEGIN
  WITH combined_users AS (
    SELECT
      au.id::text AS uid,
      LEAST(au.created_at, COALESCE(up.created_at, au.created_at)) AS created_ts,
      GREATEST(au.last_sign_in_at, up.last_active_at, au.created_at) AS active_ts,
      (au.email_confirmed_at IS NOT NULL) AS verified,
      LOWER(COALESCE(NULLIF(up.device_category, ''), 'desktop')) AS dev_cat
    FROM auth.users au
    LEFT JOIN public.user_profiles up ON up.id = au.id::text
    UNION ALL
    SELECT
      up.id AS uid,
      up.created_at AS created_ts,
      COALESCE(up.last_active_at, up.created_at) AS active_ts,
      FALSE AS verified,
      LOWER(COALESCE(NULLIF(up.device_category, ''), 'desktop')) AS dev_cat
    FROM public.user_profiles up
    WHERE up.id <> 'usr_guest_demo'
      AND LOWER(COALESCE(up.email, '')) <> 'founder@preview.postbridge.ai'
      AND NOT EXISTS (SELECT 1 FROM auth.users au WHERE au.id::text = up.id)
  ),
  real_users AS (
    SELECT
      cu.uid AS user_id,
      (MIN(cu.created_ts) AT TIME ZONE v_tz)::date AS signup_date
    FROM combined_users cu
    GROUP BY cu.uid
  )
  SELECT COALESCE(MIN(signup_date), v_today)
  INTO v_earliest_signup
  FROM real_users;

  v_end := LEAST(COALESCE(p_end_date, v_today), v_today);
  v_start := COALESCE(p_start_date, GREATEST(v_earliest_signup, v_end - 5));
  IF v_start > v_end THEN
    v_start := v_end;
  END IF;

  WITH combined_users AS (
    SELECT
      au.id::text AS uid,
      LEAST(au.created_at, COALESCE(up.created_at, au.created_at)) AS created_ts,
      GREATEST(au.last_sign_in_at, up.last_active_at, au.created_at) AS active_ts,
      (au.email_confirmed_at IS NOT NULL) AS verified,
      LOWER(COALESCE(NULLIF(up.device_category, ''), 'desktop')) AS dev_cat
    FROM auth.users au
    LEFT JOIN public.user_profiles up ON up.id = au.id::text
    UNION ALL
    SELECT
      up.id AS uid,
      up.created_at AS created_ts,
      COALESCE(up.last_active_at, up.created_at) AS active_ts,
      FALSE AS verified,
      LOWER(COALESCE(NULLIF(up.device_category, ''), 'desktop')) AS dev_cat
    FROM public.user_profiles up
    WHERE up.id <> 'usr_guest_demo'
      AND LOWER(COALESCE(up.email, '')) <> 'founder@preview.postbridge.ai'
      AND NOT EXISTS (SELECT 1 FROM auth.users au WHERE au.id::text = up.id)
  ),
  real_users AS (
    SELECT
      cu.uid AS user_id,
      MIN(cu.created_ts) AS created_at,
      (MIN(cu.created_ts) AT TIME ZONE v_tz)::date AS signup_date,
      MAX(cu.active_ts) AS last_active_ts,
      BOOL_OR(cu.verified) AS is_verified,
      COALESCE(MAX(NULLIF(cu.dev_cat, '')), 'desktop') AS device_category,
      EXISTS (
        SELECT 1
        FROM public.workspaces w
        JOIN public.connected_accounts ca ON ca.workspace_id = w.id
        WHERE w.user_id::text = cu.uid
      ) AS has_channel
    FROM combined_users cu
    GROUP BY cu.uid
  ),
  daily_presence AS (
    SELECT DISTINCT raw.uid AS user_id, raw.d AS activity_date
    FROM (
      SELECT uts.user_id AS uid, uts.activity_date AS d
      FROM public.user_telemetry_sessions uts
      UNION ALL
      SELECT ute.user_id AS uid, (ute.created_at AT TIME ZONE v_tz)::date AS d
      FROM public.user_telemetry_events ute
      UNION ALL
      SELECT ru.user_id AS uid, ru.signup_date AS d
      FROM real_users ru
      UNION ALL
      SELECT ru.user_id AS uid, (ru.last_active_ts AT TIME ZONE v_tz)::date AS d
      FROM real_users ru
      WHERE ru.last_active_ts IS NOT NULL
      UNION ALL
      SELECT au.id::text AS uid, (au.last_sign_in_at AT TIME ZONE v_tz)::date AS d
      FROM auth.users au
      WHERE au.last_sign_in_at IS NOT NULL
      UNION ALL
      SELECT w.user_id::text AS uid, (p.created_at AT TIME ZONE v_tz)::date AS d
      FROM public.posts p
      JOIN public.workspaces w ON w.id = p.workspace_id
      WHERE w.user_id IS NOT NULL
      UNION ALL
      SELECT w.user_id::text AS uid, (p.published_at AT TIME ZONE v_tz)::date AS d
      FROM public.posts p
      JOIN public.workspaces w ON w.id = p.workspace_id
      WHERE w.user_id IS NOT NULL AND p.published_at IS NOT NULL
      UNION ALL
      SELECT w.user_id::text AS uid, (ca.created_at AT TIME ZONE v_tz)::date AS d
      FROM public.connected_accounts ca
      JOIN public.workspaces w ON w.id = ca.workspace_id
      WHERE w.user_id IS NOT NULL
      UNION ALL
      SELECT al.user_id AS uid, (al.created_at AT TIME ZONE v_tz)::date AS d
      FROM public.activity_logs al
      WHERE al.user_id IS NOT NULL
    ) raw
    JOIN real_users ru ON ru.user_id = raw.uid
    WHERE raw.d >= ru.signup_date
      AND raw.d <= v_today
  ),
  day_series_base AS (
    SELECT
      gs::date AS dt,
      COUNT(DISTINCT dp.user_id) AS dau,
      COUNT(DISTINCT dp.user_id) FILTER (WHERE ru.signup_date < dp.activity_date) AS returning_cnt
    FROM generate_series(v_start, v_end, interval '1 day') AS gs
    LEFT JOIN daily_presence dp ON dp.activity_date = gs::date
    LEFT JOIN real_users ru ON ru.user_id = dp.user_id
    GROUP BY gs::date
  ),
  daily_sessions_agg AS (
    SELECT
      activity_date,
      COUNT(DISTINCT COALESCE(NULLIF(device_id, ''), session_id)) AS devices,
      COALESCE(ROUND((AVG(NULLIF(active_seconds, 0)) / 60.0)::numeric, 1), 0) AS avg_min
    FROM public.user_telemetry_sessions
    WHERE activity_date BETWEEN v_start AND v_end
    GROUP BY activity_date
  ),
  daily_posts_agg AS (
    SELECT
      (COALESCE(published_at, created_at) AT TIME ZONE v_tz)::date AS post_date,
      COUNT(*) FILTER (WHERE COALESCE(status, 'draft') <> 'draft') AS posts_cnt
    FROM public.posts
    WHERE (COALESCE(published_at, created_at) AT TIME ZONE v_tz)::date BETWEEN v_start AND v_end
    GROUP BY 1
  ),
  daily_signups_agg AS (
    SELECT signup_date, COUNT(*) AS cnt
    FROM real_users
    WHERE signup_date BETWEEN v_start AND v_end
    GROUP BY signup_date
  ),
  peak_dau_row AS (
    SELECT dsb.dau, dsb.dt, GREATEST(COALESCE(dsa.devices, 0), dsb.dau) AS devices
    FROM day_series_base dsb
    LEFT JOIN daily_sessions_agg dsa ON dsa.activity_date = dsb.dt
    ORDER BY dsb.dau DESC, dsb.dt DESC
    LIMIT 1
  ),
  latest_day_row AS (
    SELECT dsb.dt, dsb.dau, dsb.returning_cnt
    FROM day_series_base dsb
    ORDER BY (dsb.dau > 0) DESC, dsb.dt DESC
    LIMIT 1
  ),
  user_day_secs AS (
    SELECT user_id, activity_date, SUM(active_seconds) AS total_secs
    FROM public.user_telemetry_sessions
    WHERE activity_date BETWEEN v_start AND v_end
      AND active_seconds > 0
    GROUP BY user_id, activity_date
  ),
  duration_stats AS (
    SELECT
      COUNT(*) AS timed_sessions_count,
      COALESCE(ROUND((PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY total_secs) / 60.0)::numeric, 1), 0) AS median_minutes
    FROM user_day_secs
  ),
  peak_duration_row AS (
    SELECT
      activity_date,
      COALESCE(ROUND((AVG(total_secs) / 60.0)::numeric, 1), 0) AS avg_min
    FROM user_day_secs
    GROUP BY activity_date
    ORDER BY avg_min DESC, activity_date DESC
    LIMIT 1
  ),
  cohorts_raw AS (
    SELECT
      ru.signup_date AS cohort_date,
      COUNT(DISTINCT ru.user_id) AS accounts,
      CASE WHEN ru.signup_date + 1 <= v_today
        THEN COUNT(DISTINCT ru.user_id) FILTER (
          WHERE EXISTS (SELECT 1 FROM daily_presence dp WHERE dp.user_id = ru.user_id AND dp.activity_date = ru.signup_date + 1)
        ) ELSE NULL END AS d1_cnt,
      CASE WHEN ru.signup_date + 1 <= v_today
        THEN ROUND((COUNT(DISTINCT ru.user_id) FILTER (
          WHERE EXISTS (SELECT 1 FROM daily_presence dp WHERE dp.user_id = ru.user_id AND dp.activity_date = ru.signup_date + 1)
        ) * 100.0) / NULLIF(COUNT(DISTINCT ru.user_id), 0), 1)
        ELSE NULL END AS d1_pct,
      CASE WHEN ru.signup_date + 2 <= v_today
        THEN COUNT(DISTINCT ru.user_id) FILTER (
          WHERE EXISTS (SELECT 1 FROM daily_presence dp WHERE dp.user_id = ru.user_id AND dp.activity_date = ru.signup_date + 2)
        ) ELSE NULL END AS d2_cnt,
      CASE WHEN ru.signup_date + 2 <= v_today
        THEN ROUND((COUNT(DISTINCT ru.user_id) FILTER (
          WHERE EXISTS (SELECT 1 FROM daily_presence dp WHERE dp.user_id = ru.user_id AND dp.activity_date = ru.signup_date + 2)
        ) * 100.0) / NULLIF(COUNT(DISTINCT ru.user_id), 0), 1)
        ELSE NULL END AS d2_pct,
      CASE WHEN ru.signup_date + 3 <= v_today
        THEN COUNT(DISTINCT ru.user_id) FILTER (
          WHERE EXISTS (SELECT 1 FROM daily_presence dp WHERE dp.user_id = ru.user_id AND dp.activity_date = ru.signup_date + 3)
        ) ELSE NULL END AS d3_cnt,
      CASE WHEN ru.signup_date + 3 <= v_today
        THEN ROUND((COUNT(DISTINCT ru.user_id) FILTER (
          WHERE EXISTS (SELECT 1 FROM daily_presence dp WHERE dp.user_id = ru.user_id AND dp.activity_date = ru.signup_date + 3)
        ) * 100.0) / NULLIF(COUNT(DISTINCT ru.user_id), 0), 1)
        ELSE NULL END AS d3_pct
    FROM real_users ru
    WHERE ru.signup_date BETWEEN v_start AND v_end
    GROUP BY ru.signup_date
  ),
  largest_cohort_row AS (
    SELECT accounts, cohort_date
    FROM cohorts_raw
    ORDER BY accounts DESC, cohort_date DESC
    LIMIT 1
  ),
  poster_retention AS (
    SELECT
      EXISTS (
        SELECT 1
        FROM public.posts p
        JOIN public.workspaces w ON w.id = p.workspace_id
        WHERE w.user_id::text = ru.user_id
          AND COALESCE(p.status, 'draft') <> 'draft'
      ) AS is_poster,
      EXISTS (
        SELECT 1
        FROM daily_presence dp
        WHERE dp.user_id = ru.user_id
          AND dp.activity_date > ru.signup_date
      ) AS returned_after_signup
    FROM real_users ru
    WHERE ru.signup_date <= (v_today - 1)
  ),
  posts_window AS (
    SELECT *
    FROM public.posts p
    WHERE (COALESCE(p.published_at, p.created_at) AT TIME ZONE v_tz)::date BETWEEN v_start AND v_end
  ),
  posts_stats AS (
    SELECT
      COUNT(*) FILTER (WHERE COALESCE(status, 'draft') <> 'draft') AS total_posts,
      COUNT(*) FILTER (WHERE status IN ('published', 'partially_published')) AS published_posts,
      COUNT(*) FILTER (WHERE status = 'scheduled') AS scheduled_posts,
      COUNT(*) FILTER (WHERE status = 'failed') AS failed_posts,
      COUNT(*) FILTER (WHERE status = 'draft') AS draft_posts,
      COALESCE(SUM(
        CASE WHEN COALESCE(status, 'draft') <> 'draft' THEN
          GREATEST(
            COALESCE(array_length(target_account_ids, 1), 0),
            CASE
              WHEN results IS NOT NULL AND jsonb_typeof(results) = 'object'
              THEN (SELECT COUNT(*) FROM jsonb_object_keys(results))
              ELSE 0
            END
          )
        ELSE 0 END
      ), 0) AS channel_dispatches,
      (
        SELECT COUNT(DISTINCT w.user_id::text)
        FROM posts_window pw
        JOIN public.workspaces w ON w.id = pw.workspace_id
        JOIN real_users ru ON ru.user_id = w.user_id::text
        WHERE COALESCE(pw.status, 'draft') <> 'draft'
      ) AS accounts_posted
    FROM posts_window
  ),
  engagement_stats AS (
    SELECT
      COALESCE(SUM(CASE WHEN (kv.val->'analytics'->>'likes') ~ '^\d+$' THEN (kv.val->'analytics'->>'likes')::bigint ELSE 0 END), 0) AS total_likes,
      COALESCE(SUM(CASE WHEN (kv.val->'analytics'->>'comments') ~ '^\d+$' THEN (kv.val->'analytics'->>'comments')::bigint ELSE 0 END), 0) AS total_comments,
      COALESCE(SUM(CASE WHEN (kv.val->'analytics'->>'shares') ~ '^\d+$' THEN (kv.val->'analytics'->>'shares')::bigint ELSE 0 END), 0) AS total_shares,
      COALESCE(SUM(CASE WHEN (kv.val->'analytics'->>'views') ~ '^\d+$' THEN (kv.val->'analytics'->>'views')::bigint ELSE 0 END), 0) AS total_views,
      COALESCE(SUM(CASE WHEN (kv.val->'analytics'->>'impressions') ~ '^\d+$' THEN (kv.val->'analytics'->>'impressions')::bigint ELSE 0 END), 0) AS total_impressions
    FROM posts_window p
    CROSS JOIN LATERAL jsonb_each(COALESCE(p.results, '{}'::jsonb)) AS kv(k, val)
  ),
  user_totals AS (
    SELECT
      COUNT(*) AS all_time,
      COUNT(*) FILTER (WHERE has_channel) AS all_time_channels,
      COUNT(*) FILTER (WHERE is_verified) AS verified_cnt,
      COUNT(*) FILTER (WHERE signup_date BETWEEN v_start AND v_end) AS win_created,
      COUNT(*) FILTER (WHERE signup_date BETWEEN v_start AND v_end AND has_channel) AS win_channels,
      COUNT(*) FILTER (WHERE device_category IN ('mobile', 'tablet')) AS mobile_cnt,
      COUNT(*) FILTER (WHERE device_category = 'desktop') AS desktop_cnt
    FROM real_users
  ),
  cohort_summary AS (
    SELECT
      COALESCE(SUM(d1_cnt), 0) AS d1_num,
      COALESCE(SUM(CASE WHEN d1_cnt IS NOT NULL THEN accounts ELSE 0 END), 0) AS d1_den
    FROM cohorts_raw
  ),
  poster_summary AS (
    SELECT
      COALESCE(ROUND((COUNT(*) FILTER (WHERE is_poster AND returned_after_signup) * 100.0) / NULLIF(COUNT(*) FILTER (WHERE is_poster), 0), 0), 0) AS posters_return_pct,
      COALESCE(ROUND((COUNT(*) FILTER (WHERE NOT is_poster AND returned_after_signup) * 100.0) / NULLIF(COUNT(*) FILTER (WHERE NOT is_poster), 0), 0), 0) AS nonposters_return_pct
    FROM poster_retention
  )
  SELECT jsonb_build_object(
    'window', jsonb_build_object(
      'startDate', to_char(v_start, 'YYYY-MM-DD'),
      'endDate', to_char(v_end, 'YYYY-MM-DD'),
      'startLabel', to_char(v_start, 'Mon FMDD, YYYY'),
      'endLabel', to_char(v_end, 'Mon FMDD, YYYY'),
      'daysCount', (v_end - v_start + 1),
      'earliestSignupDate', to_char(v_earliest_signup, 'YYYY-MM-DD'),
      'timezone', v_tz,
      'cutoffTime', to_char(now() AT TIME ZONE v_tz, 'HH24:MI')
    ),
    'kpis', jsonb_build_object(
      'accountsCreated', ut.win_created,
      'accountsAllTime', ut.all_time,
      'accountsWithChannel', ut.win_channels,
      'allTimeWithChannel', ut.all_time_channels,
      'channelConnectedPct', COALESCE(ROUND((ut.win_channels * 100.0) / NULLIF(ut.win_created, 0), 0), 0),
      'allTimeChannelConnectedPct', COALESCE(ROUND((ut.all_time_channels * 100.0) / NULLIF(ut.all_time, 0), 0), 0),
      'peakDau', COALESCE((SELECT dau FROM peak_dau_row), 0),
      'peakDauDate', (SELECT to_char(dt, 'Mon FMDD') FROM peak_dau_row),
      'peakDayDevices', COALESCE((SELECT devices FROM peak_dau_row), 0),
      'day1RetentionPct', COALESCE(ROUND((cs.d1_num * 100.0) / NULLIF(cs.d1_den, 0), 0), 0),
      'day1RetainedCount', cs.d1_num,
      'day1EligibleCount', cs.d1_den,
      'largestCohortSize', COALESCE((SELECT accounts FROM largest_cohort_row), 0),
      'largestCohortDate', (SELECT to_char(cohort_date, 'Mon FMDD') FROM largest_cohort_row),
      'latestDayLabel', COALESCE((SELECT to_char(dt, 'Mon FMDD') FROM latest_day_row), to_char(v_end, 'Mon FMDD')),
      'latestReturningPct', COALESCE(ROUND(((SELECT returning_cnt FROM latest_day_row) * 100.0) / NULLIF((SELECT dau FROM latest_day_row), 0), 1), 0),
      'latestReturningCount', COALESCE((SELECT returning_cnt FROM latest_day_row), 0),
      'latestTotalActives', COALESCE((SELECT dau FROM latest_day_row), 0),
      'medianSessionMinutes', ds.median_minutes,
      'avgPeakMinutes', COALESCE((SELECT avg_min FROM peak_duration_row), 0),
      'peakDurationDate', (SELECT to_char(activity_date, 'Mon FMDD') FROM peak_duration_row),
      'timedSessionsCount', ds.timed_sessions_count,
      'accountsPosted', ps.accounts_posted,
      'accountsPostedPct', COALESCE(ROUND((ps.accounts_posted * 100.0) / NULLIF(ut.all_time, 0), 1), 0),
      'postersReturnPct', prs.posters_return_pct,
      'nonPostersReturnPct', prs.nonposters_return_pct,
      'totalPosts', ps.total_posts,
      'publishedPosts', ps.published_posts,
      'scheduledPosts', ps.scheduled_posts,
      'failedPosts', ps.failed_posts,
      'draftPosts', ps.draft_posts,
      'channelDispatches', ps.channel_dispatches,
      'totalLikes', es.total_likes,
      'totalComments', es.total_comments,
      'totalShares', es.total_shares,
      'totalViews', es.total_views,
      'totalImpressions', es.total_impressions,
      'totalEngagement', (es.total_likes + es.total_comments + es.total_shares)
    ),
    'dailySeries', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'date', to_char(dsb.dt, 'YYYY-MM-DD'),
        'label', to_char(dsb.dt, 'Mon FMDD'),
        'newAccounts', COALESCE(dsg.cnt, 0),
        'dau', dsb.dau,
        'returningUsers', dsb.returning_cnt,
        'devices', GREATEST(COALESCE(dsa.devices, 0), dsb.dau),
        'postsCreated', COALESCE(dpa.posts_cnt, 0),
        'avgMinutes', COALESCE(dsa.avg_min, 0)
      ) ORDER BY dsb.dt ASC), '[]'::jsonb)
      FROM day_series_base dsb
      LEFT JOIN daily_signups_agg dsg ON dsg.signup_date = dsb.dt
      LEFT JOIN daily_sessions_agg dsa ON dsa.activity_date = dsb.dt
      LEFT JOIN daily_posts_agg dpa ON dpa.post_date = dsb.dt
    ),
    'cohorts', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'cohortDate', to_char(c.cohort_date, 'YYYY-MM-DD'),
        'label', to_char(c.cohort_date, 'Mon FMDD'),
        'accounts', c.accounts,
        'day1Count', c.d1_cnt,
        'day1Pct', c.d1_pct,
        'day2Count', c.d2_cnt,
        'day2Pct', c.d2_pct,
        'day3Count', c.d3_cnt,
        'day3Pct', c.d3_pct
      ) ORDER BY c.cohort_date ASC), '[]'::jsonb)
      FROM cohorts_raw c
    ),
    'footer', jsonb_build_object(
      'verifiedAccounts', ut.verified_cnt,
      'connectedChannels', (SELECT COUNT(*) FROM public.connected_accounts),
      'platformBreakdown', COALESCE((
        SELECT jsonb_object_agg(platform, cnt)
        FROM (SELECT platform, COUNT(*) AS cnt FROM public.connected_accounts GROUP BY platform) pb
      ), '{}'::jsonb),
      'mobileSharePct', COALESCE(ROUND((ut.mobile_cnt * 100.0) / NULLIF(ut.mobile_cnt + ut.desktop_cnt, 0), 0), 0),
      'activeWorkspaces', (SELECT COUNT(*) FROM public.workspaces),
      'paidSubscriptions', (SELECT COUNT(*) FROM public.subscriptions WHERE LOWER(COALESCE(plan_id, 'free')) <> 'free' AND status = 'active'),
      'totalRevenue', COALESCE((SELECT SUM(amount) FROM public.payment_transactions WHERE status IN ('captured', 'paid', 'succeeded')), 0)
    ),
    'recentEvents', COALESCE((
      SELECT jsonb_agg(row_to_json(ev))
      FROM (
        SELECT
          ute.id,
          ute.event_type AS "eventType",
          COALESCE(up.email, au.email, ute.user_id) AS "actorEmail",
          ute.metadata,
          ute.created_at AS "createdAt"
        FROM public.user_telemetry_events ute
        LEFT JOIN public.user_profiles up ON up.id = ute.user_id
        LEFT JOIN auth.users au ON au.id::text = ute.user_id
        ORDER BY ute.created_at DESC
        LIMIT 20
      ) ev
    ), '[]'::jsonb)
  )
  INTO v_result
  FROM user_totals ut, cohort_summary cs, duration_stats ds, posts_stats ps, engagement_stats es, poster_summary prs;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_growth_metrics(DATE, DATE, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_admin_growth_metrics(DATE, DATE, TEXT) TO authenticated, anon, service_role;
