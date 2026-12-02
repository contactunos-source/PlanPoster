-- ==============================================================================
-- PLANPOSTER MIGRATION: Persistent Organization Name, Creation Date Sync & Hardened Profile RLS
-- ==============================================================================

-- 1. Add organization_name column to user_profiles (default: 'My organization')
ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS organization_name TEXT NOT NULL DEFAULT 'My organization';

-- Add safe length check constraint if not already present
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'user_profiles_organization_name_len_check'
      AND conrelid = 'public.user_profiles'::regclass
  ) THEN
    ALTER TABLE public.user_profiles
      ADD CONSTRAINT user_profiles_organization_name_len_check
      CHECK (char_length(trim(organization_name)) BETWEEN 1 AND 80);
  END IF;
END $$;

-- 2. Backfill user_profiles from auth.users for any existing authenticated users missing a profile row
INSERT INTO public.user_profiles (
  id,
  email,
  full_name,
  avatar_url,
  organization_name,
  role,
  status,
  plan,
  created_at,
  last_active_at,
  updated_at
)
SELECT
  au.id::text,
  au.email,
  COALESCE(au.raw_user_meta_data->>'full_name', au.raw_user_meta_data->>'name', split_part(au.email, '@', 1)),
  COALESCE(au.raw_user_meta_data->>'avatar_url', au.raw_user_meta_data->>'picture', ''),
  COALESCE(
    NULLIF(trim(au.raw_user_meta_data->>'organization_name'), ''),
    'My organization'
  ),
  CASE
    WHEN LOWER(COALESCE(au.email, '')) IN (
      'planposter.team@gmail.com',
      'noobsonu001@gmail.com',
      'admin@postingtube.com',
      'onmansonu@gmail.com'
    ) THEN 'owner'
    ELSE 'customer'
  END,
  'active',
  'free',
  COALESCE(au.created_at, now()),
  COALESCE(au.last_sign_in_at, au.created_at, now()),
  now()
FROM auth.users au
WHERE au.email IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.user_profiles up2
    WHERE LOWER(up2.email) = LOWER(au.email)
      AND up2.id <> au.id::text
  )
ON CONFLICT (id) DO UPDATE SET
  organization_name = CASE
    WHEN public.user_profiles.organization_name IS NULL
      OR trim(public.user_profiles.organization_name) = ''
      OR public.user_profiles.organization_name = 'My organization'
    THEN COALESCE(
      NULLIF(trim(EXCLUDED.organization_name), ''),
      public.user_profiles.organization_name,
      'My organization'
    )
    ELSE public.user_profiles.organization_name
  END,
  created_at = COALESCE(public.user_profiles.created_at, EXCLUDED.created_at);

-- 3. Backfill organization_name from any custom workspace name if already set
UPDATE public.user_profiles up
SET organization_name = trim(w.name),
    updated_at = now()
FROM public.workspaces w
WHERE w.user_id::text = up.id
  AND w.name IS NOT NULL
  AND trim(w.name) <> ''
  AND w.name NOT IN ('Personal Workspace', 'PostingTube', 'Plan Poster', 'My Workspace', 'My organization')
  AND up.organization_name = 'My organization';

-- 4. Update new auth user trigger so organization_name & created_at are always synced
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_org_name TEXT;
BEGIN
  v_org_name := COALESCE(
    NULLIF(left(trim(new.raw_user_meta_data->>'organization_name'), 80), ''),
    'My organization'
  );

  INSERT INTO public.user_profiles (
    id,
    email,
    full_name,
    avatar_url,
    organization_name,
    role,
    status,
    plan,
    created_at,
    last_active_at,
    updated_at
  )
  VALUES (
    new.id::text,
    new.email,
    COALESCE(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)),
    COALESCE(new.raw_user_meta_data->>'avatar_url', new.raw_user_meta_data->>'picture', ''),
    v_org_name,
    'customer',
    'active',
    'free',
    COALESCE(new.created_at, now()),
    COALESCE(new.last_sign_in_at, new.created_at, now()),
    now()
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    full_name = COALESCE(NULLIF(EXCLUDED.full_name, ''), public.user_profiles.full_name),
    avatar_url = COALESCE(NULLIF(EXCLUDED.avatar_url, ''), public.user_profiles.avatar_url),
    last_active_at = COALESCE(EXCLUDED.last_active_at, public.user_profiles.last_active_at),
    updated_at = now();

  RETURN NEW;
END;
$$;

-- 5. Protect sensitive billing/role columns on user_profiles against direct client-side tampering
CREATE OR REPLACE FUNCTION public.protect_user_profile_sensitive_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  -- Allow postgres/service_role/triggers running cleanly to update anything
  IF auth.uid() IS NOT NULL AND current_user IN ('authenticated', 'anon') THEN
    NEW.role := OLD.role;
    NEW.plan := OLD.plan;
    NEW.billing_cycle := OLD.billing_cycle;
    NEW.payment_status := OLD.payment_status;
    NEW.status := OLD.status;
    NEW.razorpay_customer_id := OLD.razorpay_customer_id;
    NEW.stripe_customer_id := OLD.stripe_customer_id;
    NEW.created_at := OLD.created_at;
    NEW.id := OLD.id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_protect_user_profile_sensitive_columns
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_user_profile_sensitive_columns();

-- 6. Strict RLS Policies on public.user_profiles (own-row access only, zero DROP needed)
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'user_profiles' AND policyname = 'Users can view own profile'
  ) THEN
    EXECUTE $pol$
      CREATE POLICY "Users can view own profile"
        ON public.user_profiles
        FOR SELECT
        TO authenticated
        USING ((select auth.uid())::text = id)
    $pol$;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'user_profiles' AND policyname = 'Users can insert own profile'
  ) THEN
    EXECUTE $pol$
      CREATE POLICY "Users can insert own profile"
        ON public.user_profiles
        FOR INSERT
        TO authenticated
        WITH CHECK (
          (select auth.uid())::text = id
          AND role = 'customer'
          AND plan = 'free'
          AND payment_status = 'free'
        )
    $pol$;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'user_profiles' AND policyname = 'Users can update own profile'
  ) THEN
    EXECUTE $pol$
      CREATE POLICY "Users can update own profile"
        ON public.user_profiles
        FOR UPDATE
        TO authenticated
        USING ((select auth.uid())::text = id)
        WITH CHECK ((select auth.uid())::text = id)
    $pol$;
  END IF;
END $$;

-- 7. Scoped RPC to read caller's organization profile & authentic created_at
CREATE OR REPLACE FUNCTION public.get_my_organization_profile()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_profile public.user_profiles%ROWTYPE;
  v_auth_created TIMESTAMPTZ;
  v_auth_email TEXT;
  v_auth_meta JSONB;
  v_ws_name TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_profile
  FROM public.user_profiles
  WHERE id = v_uid::text
  LIMIT 1;

  IF v_profile.id IS NULL THEN
    SELECT created_at, email, raw_user_meta_data
    INTO v_auth_created, v_auth_email, v_auth_meta
    FROM auth.users
    WHERE id = v_uid
    LIMIT 1;

    IF v_auth_email IS NOT NULL THEN
      INSERT INTO public.user_profiles (
        id, email, full_name, avatar_url, organization_name, created_at, last_active_at, updated_at
      )
      VALUES (
        v_uid::text,
        v_auth_email,
        COALESCE(v_auth_meta->>'full_name', v_auth_meta->>'name', split_part(v_auth_email, '@', 1)),
        COALESCE(v_auth_meta->>'avatar_url', v_auth_meta->>'picture', ''),
        COALESCE(NULLIF(left(trim(v_auth_meta->>'organization_name'), 80), ''), 'My organization'),
        COALESCE(v_auth_created, now()),
        now(),
        now()
      )
      ON CONFLICT (id) DO NOTHING;

      SELECT * INTO v_profile
      FROM public.user_profiles
      WHERE id = v_uid::text
      LIMIT 1;
    END IF;
  END IF;

  -- Check workspace fallback name if user_profiles still has default
  SELECT w.name INTO v_ws_name
  FROM public.workspaces w
  WHERE w.user_id = v_uid
  ORDER BY w.created_at ASC
  LIMIT 1;

  RETURN jsonb_build_object(
    'userId', v_uid::text,
    'email', COALESCE(v_profile.email, v_auth_email, ''),
    'fullName', COALESCE(v_profile.full_name, split_part(COALESCE(v_profile.email, v_auth_email, 'Creator'), '@', 1)),
    'avatarUrl', COALESCE(v_profile.avatar_url, ''),
    'organizationName', CASE
      WHEN NULLIF(trim(COALESCE(v_profile.organization_name, '')), '') IS NOT NULL
        AND v_profile.organization_name <> 'My organization'
        THEN v_profile.organization_name
      WHEN NULLIF(trim(COALESCE(v_ws_name, '')), '') IS NOT NULL
        AND v_ws_name NOT IN ('Personal Workspace', 'PostingTube', 'Plan Poster', 'My Workspace')
        THEN v_ws_name
      ELSE COALESCE(NULLIF(trim(v_profile.organization_name), ''), 'My organization')
    END,
    'createdAt', COALESCE(v_profile.created_at, v_auth_created, now()),
    'plan', COALESCE(v_profile.plan, 'free')
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_organization_profile() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_organization_profile() TO authenticated;

-- 8. Scoped RPC to update caller's organization_name across user_profiles & workspaces
CREATE OR REPLACE FUNCTION public.update_my_organization_name(p_organization_name TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_clean TEXT := trim(COALESCE(p_organization_name, ''));
  v_auth_created TIMESTAMPTZ;
  v_auth_email TEXT;
  v_auth_meta JSONB;
  v_profile public.user_profiles%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATION_REQUIRED: You must be signed in to update your organization name.' USING ERRCODE = 'P0001';
  END IF;

  IF char_length(v_clean) < 1 THEN
    RAISE EXCEPTION 'INVALID_ORGANIZATION_NAME: Organization name cannot be empty.' USING ERRCODE = 'P0001';
  END IF;

  IF char_length(v_clean) > 80 THEN
    v_clean := left(v_clean, 80);
  END IF;

  SELECT created_at, email, raw_user_meta_data
  INTO v_auth_created, v_auth_email, v_auth_meta
  FROM auth.users
  WHERE id = v_uid
  LIMIT 1;

  UPDATE public.user_profiles
  SET organization_name = v_clean,
      updated_at = now()
  WHERE id = v_uid::text
     OR (v_auth_email IS NOT NULL AND LOWER(email) = LOWER(v_auth_email));

  IF NOT FOUND THEN
    INSERT INTO public.user_profiles (
      id, email, full_name, avatar_url, organization_name, created_at, last_active_at, updated_at
    )
    VALUES (
      v_uid::text,
      COALESCE(v_auth_email, v_uid::text || '@planposter.local'),
      COALESCE(v_auth_meta->>'full_name', v_auth_meta->>'name', split_part(COALESCE(v_auth_email, 'Creator'), '@', 1)),
      COALESCE(v_auth_meta->>'avatar_url', v_auth_meta->>'picture', ''),
      v_clean,
      COALESCE(v_auth_created, now()),
      now(),
      now()
    )
    ON CONFLICT (id) DO UPDATE SET
      organization_name = v_clean,
      updated_at = now();
  END IF;

  -- Sync matching personal workspace name if row exists
  UPDATE public.workspaces
  SET name = v_clean
  WHERE user_id = v_uid;

  SELECT * INTO v_profile
  FROM public.user_profiles
  WHERE id = v_uid::text
     OR (v_auth_email IS NOT NULL AND LOWER(email) = LOWER(v_auth_email))
  ORDER BY (id = v_uid::text) DESC
  LIMIT 1;

  RETURN jsonb_build_object(
    'success', TRUE,
    'organizationName', v_profile.organization_name,
    'createdAt', v_profile.created_at,
    'updatedAt', v_profile.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.update_my_organization_name(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_my_organization_name(TEXT) TO authenticated;

-- 9. Explicitly revoke anon RPC execution per Supabase default schema privileges
REVOKE ALL ON FUNCTION public.get_my_organization_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_organization_profile() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.update_my_organization_name(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_my_organization_name(TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.protect_user_profile_sensitive_columns() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.protect_user_profile_sensitive_columns() TO service_role;
