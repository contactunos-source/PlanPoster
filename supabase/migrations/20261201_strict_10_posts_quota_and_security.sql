-- ==============================================================================
-- PLANPOSTER MIGRATION: Strict 10 Posts/Month Free Plan, Failed Post Exclusion,
-- Serialized Atomic Quota Enforcement, Channel Limit Guard, & Hardened RLS Wall
-- ==============================================================================

-- 1. Update Free subscription plan to 10 shared monthly posts (keep 3 channels)
UPDATE public.subscription_plans
SET
  monthly_posts_limit = 10,
  features = '["3 connected social accounts", "10 successful or scheduled posts per month (shared across all accounts)", "Failed posts never count toward quota", "Core scheduling & publishing", "Basic analytics", "1 user"]'::jsonb,
  updated_at = now()
WHERE id = 'free';

-- 2. Reconcile any historical failed posts in post_usage_ledger so they never consume quota
UPDATE public.post_usage_ledger l
SET status = 'failed'
FROM public.posts p
WHERE l.post_id = p.id
  AND p.status = 'failed'
  AND COALESCE(l.status, 'committed') = 'committed';

-- Ensure account_id defaults cleanly to 'shared' on null rows going forward if helpful
-- (leave existing NULL account_id rows intact cleanly)

-- 3. Trusted JWT owner helper (reads auth.jwt()->>'email', never user_metadata)
CREATE OR REPLACE FUNCTION public.is_platform_owner_jwt()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT LOWER(COALESCE(auth.jwt()->>'email', '')) IN (
    'planposter.team@gmail.com',
    'noobsonu001@gmail.com',
    'admin@postingtube.com',
    'onmansonu@gmail.com'
  );
$$;

REVOKE ALL ON FUNCTION public.is_platform_owner_jwt() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_platform_owner_jwt() TO authenticated, anon, service_role;

-- 4. Plan limit resolver (defaults strictly to Free = 3 channels, 10 monthly posts)
CREATE OR REPLACE FUNCTION public.resolve_active_plan_limits(p_user_id TEXT)
RETURNS TABLE(plan_id TEXT, channels_limit INT, monthly_posts_limit INT)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_plan_id TEXT := 'free';
  v_channels INT := 3;
  v_posts INT := 10;
BEGIN
  IF p_user_id IS NOT NULL AND length(trim(p_user_id)) > 0 THEN
    SELECT LOWER(s.plan_id)
    INTO v_plan_id
    FROM public.subscriptions s
    WHERE s.user_id = trim(p_user_id)
      AND s.status = 'active'
      AND (s.current_period_end IS NULL OR s.current_period_end > now())
    ORDER BY s.created_at DESC
    LIMIT 1;
  END IF;

  IF v_plan_id IS NULL THEN
    v_plan_id := 'free';
  END IF;

  IF v_plan_id = 'creator_pro' THEN
    v_plan_id := 'pro';
  ELSIF v_plan_id = 'agency_scale' THEN
    v_plan_id := 'agency';
  END IF;

  SELECT sp.channels_limit, sp.monthly_posts_limit
  INTO v_channels, v_posts
  FROM public.subscription_plans sp
  WHERE sp.id = v_plan_id
  LIMIT 1;

  IF v_channels IS NULL THEN
    v_channels := CASE
      WHEN v_plan_id = 'starter' THEN 5
      WHEN v_plan_id = 'pro' THEN 10
      WHEN v_plan_id = 'growth' THEN 15
      WHEN v_plan_id = 'agency' THEN 30
      ELSE 3
    END;
  END IF;

  IF v_posts IS NULL THEN
    v_posts := CASE WHEN v_plan_id = 'free' THEN 10 ELSE -1 END;
  ELSIF v_plan_id = 'free' THEN
    v_posts := LEAST(10, GREATEST(0, v_posts));
  END IF;

  RETURN QUERY SELECT v_plan_id, v_channels, v_posts;
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_active_plan_limits(TEXT) FROM PUBLIC;

-- 5. Hardened Atomic Quota Reservation RPC (advisory lock serialized; excludes failed posts)
CREATE OR REPLACE FUNCTION public.check_and_reserve_monthly_usage(
  p_user_id TEXT,
  p_workspace_id UUID,
  p_post_id TEXT,
  p_month_key TEXT,
  p_action_type TEXT DEFAULT 'scheduled',
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_plan_id TEXT := 'free';
  v_channels_limit INT := 3;
  v_limit INT := 10;
  v_used_count INT := 0;
  v_already_committed BOOLEAN := FALSE;
  v_auth_uid UUID := auth.uid();
  v_effective_user TEXT := NULLIF(trim(COALESCE(p_user_id, '')), '');
  v_ws_owner TEXT := NULL;
BEGIN
  IF v_effective_user IS NULL OR p_post_id IS NULL OR length(trim(p_post_id)) = 0 OR p_month_key IS NULL THEN
    RETURN jsonb_build_object(
      'allowed', FALSE,
      'plan_id', 'free',
      'used_count', 0,
      'limit', 10,
      'remaining', 0,
      'reason', 'Missing verified user, post, or month parameter.'
    );
  END IF;

  -- If called with an authenticated user session JWT, prevent cross-user/workspace spoofing
  IF v_auth_uid IS NOT NULL THEN
    IF v_effective_user <> v_auth_uid::text THEN
      RETURN jsonb_build_object(
        'allowed', FALSE,
        'plan_id', 'free',
        'used_count', 0,
        'limit', 10,
        'remaining', 0,
        'reason', 'Unauthorized: user mismatch.'
      );
    END IF;

    IF p_workspace_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.workspaces w
      WHERE w.id = p_workspace_id
        AND (
          w.user_id = v_auth_uid
          OR (w.id = '00000000-0000-0000-0000-000000000001'::uuid AND public.is_platform_owner_jwt())
        )
    ) THEN
      RETURN jsonb_build_object(
        'allowed', FALSE,
        'plan_id', 'free',
        'used_count', 0,
        'limit', 10,
        'remaining', 0,
        'reason', 'Unauthorized: workspace mismatch.'
      );
    END IF;
  END IF;

  IF p_workspace_id IS NOT NULL THEN
    SELECT w.user_id::text INTO v_ws_owner
    FROM public.workspaces w
    WHERE w.id = p_workspace_id;
  END IF;

  -- Serialize concurrent quota checks & reservations per workspace/user+month
  PERFORM pg_advisory_xact_lock(
    hashtext(COALESCE(p_workspace_id::text, v_effective_user) || ':' || p_month_key)
  );
  PERFORM set_config('app.internal_ledger_op', 'on', true);

  SELECT l.plan_id, l.channels_limit, l.monthly_posts_limit
  INTO v_plan_id, v_channels_limit, v_limit
  FROM public.resolve_active_plan_limits(COALESCE(v_ws_owner, v_effective_user)) l;

  -- Paid plans have unlimited posts (-1)
  IF v_plan_id <> 'free' OR v_limit < 0 THEN
    UPDATE public.post_usage_ledger
    SET status = 'committed',
        action_type = COALESCE(p_action_type, action_type),
        idempotency_key = COALESCE(p_idempotency_key, idempotency_key)
    WHERE post_id = p_post_id AND month_key = p_month_key;

    IF NOT FOUND THEN
      INSERT INTO public.post_usage_ledger (
        user_id, workspace_id, account_id, post_id, month_key, action_type, status, idempotency_key
      )
      VALUES (
        v_effective_user, p_workspace_id, 'shared', p_post_id, p_month_key, COALESCE(p_action_type, 'schedule'), 'committed', p_idempotency_key
      )
      ON CONFLICT (post_id, account_id) DO UPDATE
      SET status = 'committed',
          month_key = EXCLUDED.month_key,
          action_type = EXCLUDED.action_type;
    END IF;

    RETURN jsonb_build_object(
      'allowed', TRUE,
      'plan_id', v_plan_id,
      'used_count', 0,
      'limit', -1,
      'remaining', 999999
    );
  END IF;

  -- Count ONLY distinct committed posts (exclude failed / draft rows)
  SELECT EXISTS (
    SELECT 1 FROM public.post_usage_ledger l
    WHERE l.post_id = p_post_id
      AND l.month_key = p_month_key
      AND COALESCE(l.status, 'committed') = 'committed'
      AND (
        (p_workspace_id IS NOT NULL AND l.workspace_id = p_workspace_id)
        OR l.user_id = v_effective_user
      )
  ) INTO v_already_committed;

  SELECT COUNT(DISTINCT combined.pid) INTO v_used_count
  FROM (
    SELECT l.post_id AS pid
    FROM public.post_usage_ledger l
    WHERE l.month_key = p_month_key
      AND COALESCE(l.status, 'committed') = 'committed'
      AND (
        (p_workspace_id IS NOT NULL AND l.workspace_id = p_workspace_id)
        OR l.user_id = v_effective_user
      )
    UNION
    SELECT p.id AS pid
    FROM public.posts p
    WHERE p.status IN ('scheduled', 'published', 'partially_published', 'publishing')
      AND to_char(COALESCE(p.published_at, p.scheduled_for, p.created_at) AT TIME ZONE 'UTC', 'YYYY-MM') = p_month_key
      AND (
        (p_workspace_id IS NOT NULL AND p.workspace_id = p_workspace_id)
        OR (v_effective_user IS NOT NULL AND p.workspace_id IN (
          SELECT id FROM public.workspaces WHERE user_id::text = v_effective_user
        ))
      )
  ) combined;

  IF v_already_committed THEN
    RETURN jsonb_build_object(
      'allowed', TRUE,
      'plan_id', 'free',
      'used_count', v_used_count,
      'limit', v_limit,
      'remaining', GREATEST(0, v_limit - v_used_count),
      'already_reserved', TRUE
    );
  END IF;

  IF v_used_count >= v_limit THEN
    RETURN jsonb_build_object(
      'allowed', FALSE,
      'plan_id', 'free',
      'used_count', v_used_count,
      'limit', v_limit,
      'remaining', 0,
      'reason', 'Monthly limit reached (' || v_used_count || '/' || v_limit || ' successful or scheduled posts used this month across all channels).'
    );
  END IF;

  -- Re-activate an existing failed row if retrying, otherwise insert committed slot
  UPDATE public.post_usage_ledger
  SET status = 'committed',
      action_type = COALESCE(p_action_type, action_type),
      idempotency_key = COALESCE(p_idempotency_key, idempotency_key),
      workspace_id = COALESCE(p_workspace_id, workspace_id)
  WHERE post_id = p_post_id AND month_key = p_month_key;

  IF NOT FOUND THEN
    INSERT INTO public.post_usage_ledger (
      user_id, workspace_id, account_id, post_id, month_key, action_type, status, idempotency_key
    )
    VALUES (
      v_effective_user, p_workspace_id, 'shared', p_post_id, p_month_key, COALESCE(p_action_type, 'schedule'), 'committed', p_idempotency_key
    )
    ON CONFLICT (post_id, account_id) DO UPDATE
    SET status = 'committed',
        month_key = EXCLUDED.month_key,
        action_type = EXCLUDED.action_type,
        workspace_id = COALESCE(EXCLUDED.workspace_id, public.post_usage_ledger.workspace_id);
  END IF;

  RETURN jsonb_build_object(
    'allowed', TRUE,
    'plan_id', 'free',
    'used_count', LEAST(v_limit, v_used_count + 1),
    'limit', v_limit,
    'remaining', GREATEST(0, v_limit - (v_used_count + 1)),
    'already_reserved', FALSE
  );
END;
$$;

REVOKE ALL ON FUNCTION public.check_and_reserve_monthly_usage(TEXT, UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_and_reserve_monthly_usage(TEXT, UUID, TEXT, TEXT, TEXT, TEXT) TO authenticated, anon, service_role;

-- 6. Safe Failed-Post Quota Release RPC (only releases genuinely failed / non-published posts)
CREATE OR REPLACE FUNCTION public.release_failed_post_quota(p_post_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_auth_uid UUID := auth.uid();
  v_post_status TEXT;
  v_post_ws UUID;
  v_updated INT := 0;
BEGIN
  IF p_post_id IS NULL OR length(trim(p_post_id)) = 0 THEN
    RETURN jsonb_build_object('released', FALSE, 'reason', 'missing_post_id');
  END IF;

  SELECT status, workspace_id INTO v_post_status, v_post_ws
  FROM public.posts
  WHERE id = p_post_id;

  IF v_auth_uid IS NOT NULL AND v_post_ws IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.workspaces w
      WHERE w.id = v_post_ws
        AND (
          w.user_id = v_auth_uid
          OR (w.id = '00000000-0000-0000-0000-000000000001'::uuid AND public.is_platform_owner_jwt())
        )
    ) THEN
      RETURN jsonb_build_object('released', FALSE, 'reason', 'unauthorized');
    END IF;
  END IF;

  -- Never release already-published or actively scheduled posts
  IF v_post_status IN ('published', 'partially_published', 'scheduled') THEN
    RETURN jsonb_build_object('released', FALSE, 'reason', 'post_is_committed');
  END IF;

  PERFORM set_config('app.internal_ledger_op', 'on', true);

  UPDATE public.post_usage_ledger
  SET status = 'failed'
  WHERE post_id = p_post_id
    AND action_type <> 'delete_retained'
    AND COALESCE(status, 'committed') = 'committed';

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN jsonb_build_object('released', TRUE, 'updated', v_updated);
END;
$$;

REVOKE ALL ON FUNCTION public.release_failed_post_quota(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.release_failed_post_quota(TEXT) TO authenticated, anon, service_role;

-- 7. Trigger 1: Database-level Quota & Workspace Wall on public.posts (BEFORE INSERT OR UPDATE)
CREATE OR REPLACE FUNCTION public.enforce_posts_quota_and_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_auth_uid UUID := auth.uid();
  v_owner_id TEXT := NULL;
  v_plan_id TEXT := 'free';
  v_channels_limit INT := 3;
  v_post_limit INT := 10;
  v_month_key TEXT;
  v_old_month_key TEXT := NULL;
  v_used_count INT := 0;
BEGIN
  IF NEW.workspace_id IS NULL THEN
    RAISE EXCEPTION 'WORKSPACE_REQUIRED: Every post must belong to an isolated workspace.' USING ERRCODE = 'P0001';
  END IF;

  IF v_auth_uid IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.workspaces w
      WHERE w.id = NEW.workspace_id
        AND (
          w.user_id = v_auth_uid
          OR (w.id = '00000000-0000-0000-0000-000000000001'::uuid AND public.is_platform_owner_jwt())
        )
    ) THEN
      RAISE EXCEPTION 'UNAUTHORIZED_WORKSPACE: You cannot write to another user workspace.' USING ERRCODE = '42501';
    END IF;
  END IF;

  -- Drafts & failed posts never count toward monthly limits
  IF COALESCE(NEW.status, 'draft') NOT IN ('scheduled', 'published', 'partially_published', 'publishing') THEN
    RETURN NEW;
  END IF;

  v_month_key := to_char(COALESCE(NEW.published_at, NEW.scheduled_for, NEW.created_at, now()) AT TIME ZONE 'UTC', 'YYYY-MM');

  IF TG_OP = 'UPDATE' AND OLD.status IN ('scheduled', 'published', 'partially_published', 'publishing') THEN
    v_old_month_key := to_char(COALESCE(OLD.published_at, OLD.scheduled_for, OLD.created_at, now()) AT TIME ZONE 'UTC', 'YYYY-MM');
    IF v_old_month_key = v_month_key THEN
      -- Same committed post updating status/results within the same month
      RETURN NEW;
    END IF;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(NEW.workspace_id::text || ':' || v_month_key));

  SELECT w.user_id::text INTO v_owner_id
  FROM public.workspaces w
  WHERE w.id = NEW.workspace_id;

  SELECT l.plan_id, l.channels_limit, l.monthly_posts_limit
  INTO v_plan_id, v_channels_limit, v_post_limit
  FROM public.resolve_active_plan_limits(v_owner_id) l;

  IF v_plan_id = 'free' AND v_post_limit >= 0 THEN
    SELECT COUNT(DISTINCT combined.pid) INTO v_used_count
    FROM (
      SELECT l.post_id AS pid
      FROM public.post_usage_ledger l
      WHERE l.month_key = v_month_key
        AND COALESCE(l.status, 'committed') = 'committed'
        AND l.post_id <> NEW.id
        AND (
          l.workspace_id = NEW.workspace_id
          OR (v_owner_id IS NOT NULL AND l.user_id = v_owner_id)
        )
      UNION
      SELECT p.id AS pid
      FROM public.posts p
      WHERE p.id <> NEW.id
        AND p.status IN ('scheduled', 'published', 'partially_published', 'publishing')
        AND to_char(COALESCE(p.published_at, p.scheduled_for, p.created_at) AT TIME ZONE 'UTC', 'YYYY-MM') = v_month_key
        AND (
          p.workspace_id = NEW.workspace_id
          OR (v_owner_id IS NOT NULL AND p.workspace_id IN (
            SELECT id FROM public.workspaces WHERE user_id::text = v_owner_id
          ))
        )
    ) combined;

    IF v_used_count >= v_post_limit THEN
      RAISE EXCEPTION 'MONTHLY_POST_LIMIT_REACHED: Free plan limit of % successful or scheduled posts per month reached (%/%)',
        v_post_limit, v_used_count, v_post_limit USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_enforce_posts_quota
  BEFORE INSERT OR UPDATE ON public.posts
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_posts_quota_and_integrity();

-- 8. Trigger 2: Keep post_usage_ledger synced automatically with post lifecycle (failures release slots; deletes retain committed)
CREATE OR REPLACE FUNCTION public.sync_post_usage_ledger_lifecycle()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_owner_id TEXT := NULL;
  v_month_key TEXT;
  v_target_ws UUID;
  v_target_id TEXT;
BEGIN
  PERFORM set_config('app.internal_ledger_op', 'on', true);

  IF TG_OP = 'DELETE' THEN
    v_target_ws := OLD.workspace_id;
    v_target_id := OLD.id;
    v_month_key := to_char(COALESCE(OLD.published_at, OLD.scheduled_for, OLD.created_at, now()) AT TIME ZONE 'UTC', 'YYYY-MM');

    SELECT w.user_id::text INTO v_owner_id FROM public.workspaces w WHERE w.id = v_target_ws;

    IF OLD.status IN ('scheduled', 'published', 'partially_published', 'publishing') THEN
      INSERT INTO public.post_usage_ledger (
        user_id, workspace_id, account_id, post_id, month_key, action_type, status, idempotency_key
      )
      VALUES (
        COALESCE(v_owner_id, v_target_ws::text),
        v_target_ws,
        'shared',
        v_target_id,
        v_month_key,
        'delete_retained',
        'committed',
        'burned_' || v_month_key || '_' || v_target_id
      )
      ON CONFLICT (post_id, account_id) DO UPDATE
      SET status = 'committed',
          action_type = 'delete_retained',
          month_key = EXCLUDED.month_key;
    ELSE
      -- Deleting a draft or failed post never retains a quota slot
      DELETE FROM public.post_usage_ledger
      WHERE post_id = v_target_id AND action_type <> 'delete_retained';
    END IF;
    RETURN OLD;
  END IF;

  -- INSERT / UPDATE branch
  v_target_ws := NEW.workspace_id;
  v_target_id := NEW.id;
  v_month_key := to_char(COALESCE(NEW.published_at, NEW.scheduled_for, NEW.created_at, now()) AT TIME ZONE 'UTC', 'YYYY-MM');
  SELECT w.user_id::text INTO v_owner_id FROM public.workspaces w WHERE w.id = v_target_ws;

  IF NEW.status = 'failed' THEN
    UPDATE public.post_usage_ledger
    SET status = 'failed'
    WHERE post_id = v_target_id
      AND action_type <> 'delete_retained'
      AND COALESCE(status, 'committed') = 'committed';
  ELSIF NEW.status IN ('scheduled', 'published', 'partially_published') THEN
    UPDATE public.post_usage_ledger
    SET status = 'committed',
        month_key = v_month_key,
        workspace_id = COALESCE(v_target_ws, workspace_id)
    WHERE post_id = v_target_id;

    IF NOT FOUND THEN
      INSERT INTO public.post_usage_ledger (
        user_id, workspace_id, account_id, post_id, month_key, action_type, status, idempotency_key
      )
      VALUES (
        COALESCE(v_owner_id, v_target_ws::text),
        v_target_ws,
        'shared',
        v_target_id,
        v_month_key,
        CASE WHEN NEW.status = 'scheduled' THEN 'schedule' ELSE 'publish' END,
        'committed',
        'ledger_' || v_month_key || '_' || v_target_id
      )
      ON CONFLICT (post_id, account_id) DO UPDATE
      SET status = 'committed',
          month_key = EXCLUDED.month_key,
          action_type = EXCLUDED.action_type;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_sync_post_usage_ledger
  AFTER INSERT OR UPDATE OR DELETE ON public.posts
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_post_usage_ledger_lifecycle();

-- 9. Trigger 3: Database-level 3-Channel Limit on Free plan (public.connected_accounts)
CREATE OR REPLACE FUNCTION public.enforce_channel_limit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_auth_uid UUID := auth.uid();
  v_owner_id TEXT := NULL;
  v_plan_id TEXT := 'free';
  v_channels_limit INT := 3;
  v_post_limit INT := 10;
  v_existing_count INT := 0;
  v_is_reconnect BOOLEAN := FALSE;
BEGIN
  IF NEW.workspace_id IS NULL THEN
    RAISE EXCEPTION 'WORKSPACE_REQUIRED: Connected channel must belong to a workspace.' USING ERRCODE = 'P0001';
  END IF;

  IF v_auth_uid IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.workspaces w
      WHERE w.id = NEW.workspace_id
        AND (
          w.user_id = v_auth_uid
          OR (w.id = '00000000-0000-0000-0000-000000000001'::uuid AND public.is_platform_owner_jwt())
        )
    ) THEN
      RAISE EXCEPTION 'UNAUTHORIZED_WORKSPACE: Cannot connect account to another user workspace.' USING ERRCODE = '42501';
    END IF;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('channels:' || NEW.workspace_id::text));

  SELECT EXISTS (
    SELECT 1 FROM public.connected_accounts ca
    WHERE ca.workspace_id = NEW.workspace_id
      AND (
        ca.id = NEW.id
        OR (ca.platform = NEW.platform AND NEW.page_id IS NOT NULL AND ca.page_id = NEW.page_id)
        OR (ca.platform = NEW.platform AND NEW.username IS NOT NULL AND LOWER(ca.username) = LOWER(NEW.username))
      )
  ) INTO v_is_reconnect;

  IF v_is_reconnect THEN
    RETURN NEW;
  END IF;

  SELECT w.user_id::text INTO v_owner_id FROM public.workspaces w WHERE w.id = NEW.workspace_id;

  SELECT l.plan_id, l.channels_limit, l.monthly_posts_limit
  INTO v_plan_id, v_channels_limit, v_post_limit
  FROM public.resolve_active_plan_limits(v_owner_id) l;

  SELECT COUNT(*) INTO v_existing_count
  FROM public.connected_accounts ca
  WHERE ca.workspace_id = NEW.workspace_id
     OR (v_owner_id IS NOT NULL AND ca.workspace_id IN (
       SELECT id FROM public.workspaces WHERE user_id::text = v_owner_id
     ));

  IF v_existing_count >= v_channels_limit THEN
    RAISE EXCEPTION 'CHANNEL_LIMIT_REACHED: % plan allows up to % connected channels (%/%)',
      v_plan_id, v_channels_limit, v_existing_count, v_channels_limit USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_enforce_channel_limit
  BEFORE INSERT ON public.connected_accounts
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_channel_limit();

-- 10. Trigger 4: Prevent direct client tampering with post_usage_ledger
CREATE OR REPLACE FUNCTION public.protect_post_usage_ledger()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF pg_trigger_depth() = 0 AND COALESCE(current_setting('app.internal_ledger_op', true), '') <> 'on' AND current_user IN ('anon', 'authenticated') THEN
    RAISE EXCEPTION 'IMMUTABLE_LEDGER: Usage ledger entries cannot be modified or deleted directly.' USING ERRCODE = '42501';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

CREATE OR REPLACE TRIGGER trg_protect_post_usage_ledger
  BEFORE UPDATE OR DELETE ON public.post_usage_ledger
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_post_usage_ledger();

-- 11. Tighten RLS policies cleanly for authenticated users while preserving server compatibility
ALTER POLICY "Allow all for workspaces" ON public.workspaces
  TO anon
  USING (true)
  WITH CHECK (true);

ALTER POLICY "Allow all for posts" ON public.posts
  TO anon
  USING (true)
  WITH CHECK (true);

ALTER POLICY "Allow all for connected_accounts" ON public.connected_accounts
  TO anon
  USING (true)
  WITH CHECK (true);

ALTER POLICY "Allow all for scheduled_jobs" ON public.scheduled_jobs
  TO anon
  USING (true)
  WITH CHECK (true);

ALTER POLICY "Service or authenticated can insert usage" ON public.post_usage_ledger
  TO service_role
  WITH CHECK (true);

ALTER POLICY "Users can read own usage ledger" ON public.post_usage_ledger
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())::text
    OR (workspace_id = '00000000-0000-0000-0000-000000000001'::uuid AND public.is_platform_owner_jwt())
  );

CREATE POLICY "Server anon read usage ledger" ON public.post_usage_ledger
  FOR SELECT
  TO anon
  USING (true);

CREATE POLICY "Authenticated users manage own workspaces" ON public.workspaces
  FOR ALL
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR (id = '00000000-0000-0000-0000-000000000001'::uuid AND public.is_platform_owner_jwt())
  )
  WITH CHECK (
    user_id = (SELECT auth.uid())
    OR (id = '00000000-0000-0000-0000-000000000001'::uuid AND public.is_platform_owner_jwt())
  );

CREATE POLICY "Authenticated users manage own posts" ON public.posts
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspaces w
      WHERE w.id = workspace_id
        AND (
          w.user_id = (SELECT auth.uid())
          OR (w.id = '00000000-0000-0000-0000-000000000001'::uuid AND public.is_platform_owner_jwt())
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspaces w
      WHERE w.id = workspace_id
        AND (
          w.user_id = (SELECT auth.uid())
          OR (w.id = '00000000-0000-0000-0000-000000000001'::uuid AND public.is_platform_owner_jwt())
        )
    )
  );

CREATE POLICY "Authenticated users manage own channels" ON public.connected_accounts
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspaces w
      WHERE w.id = workspace_id
        AND (
          w.user_id = (SELECT auth.uid())
          OR (w.id = '00000000-0000-0000-0000-000000000001'::uuid AND public.is_platform_owner_jwt())
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspaces w
      WHERE w.id = workspace_id
        AND (
          w.user_id = (SELECT auth.uid())
          OR (w.id = '00000000-0000-0000-0000-000000000001'::uuid AND public.is_platform_owner_jwt())
        )
    )
  );

CREATE POLICY "Authenticated users manage own jobs" ON public.scheduled_jobs
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.posts p
      JOIN public.workspaces w ON w.id = p.workspace_id
      WHERE p.id = post_id
        AND (
          w.user_id = (SELECT auth.uid())
          OR (w.id = '00000000-0000-0000-0000-000000000001'::uuid AND public.is_platform_owner_jwt())
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.posts p
      JOIN public.workspaces w ON w.id = p.workspace_id
      WHERE p.id = post_id
        AND (
          w.user_id = (SELECT auth.uid())
          OR (w.id = '00000000-0000-0000-0000-000000000001'::uuid AND public.is_platform_owner_jwt())
        )
    )
  );

CREATE POLICY "Authenticated users view own subscriptions" ON public.subscriptions
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid())::text);

CREATE POLICY "Authenticated users view own transactions" ON public.payment_transactions
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid())::text);
