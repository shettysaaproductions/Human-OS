-- 062_account_tombstones_and_triggers.sql — Enforce Cross-App Anti-Abuse Account Tombstones & Triggers
-- Applied across HumanOS and RecrutOS on Supabase DB

CREATE TABLE IF NOT EXISTS public.account_tombstones (
  user_id UUID PRIMARY KEY,
  email TEXT,
  phone TEXT,
  device_fingerprint TEXT,
  reason TEXT DEFAULT 'account_erased_anti_abuse',
  deleted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'account_tombstones' AND column_name = 'email') THEN
    ALTER TABLE public.account_tombstones ADD COLUMN email TEXT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'account_tombstones' AND column_name = 'phone') THEN
    ALTER TABLE public.account_tombstones ADD COLUMN phone TEXT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'account_tombstones' AND column_name = 'device_fingerprint') THEN
    ALTER TABLE public.account_tombstones ADD COLUMN device_fingerprint TEXT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'account_tombstones' AND column_name = 'reason') THEN
    ALTER TABLE public.account_tombstones ADD COLUMN reason TEXT DEFAULT 'account_erased_anti_abuse';
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_account_tombstones_email ON public.account_tombstones(lower(email)) WHERE email IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_account_tombstones_phone ON public.account_tombstones(phone) WHERE phone IS NOT NULL;

ALTER TABLE public.account_tombstones ENABLE ROW LEVEL SECURITY;
GRANT ALL PRIVILEGES ON TABLE public.account_tombstones TO postgres, anon, authenticated, service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE schemaname = 'public' 
      AND tablename = 'account_tombstones' 
      AND policyname = 'Service role full access on account_tombstones'
  ) THEN
    CREATE POLICY "Service role full access on account_tombstones"
      ON public.account_tombstones
      FOR ALL
      TO service_role
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.enforce_account_tombstone()
RETURNS TRIGGER AS $$
DECLARE
  uid UUID;
BEGIN
  EXECUTE format('SELECT ($1).%I', TG_ARGV[0]) USING NEW INTO uid;
  IF uid IS NOT NULL AND EXISTS (SELECT 1 FROM public.account_tombstones WHERE user_id = uid) THEN
    RAISE EXCEPTION 'ACCOUNT_TOMBSTONE_VIOLATION: Cannot write data for deleted user %', uid;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.check_registration_tombstone()
RETURNS TRIGGER AS $$
DECLARE
  clean_phone TEXT;
BEGIN
  IF current_setting('request.jwt.claim.role', true) = 'super_admin' THEN
    RETURN NEW;
  END IF;

  IF NEW.email IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.account_tombstones 
    WHERE email IS NOT NULL AND lower(email) = lower(NEW.email)
  ) THEN
    RAISE EXCEPTION 'ACCOUNT_TOMBSTONE_VIOLATION: Registration blocked. Email % is associated with a terminated account.', NEW.email;
  END IF;

  IF NEW.phone IS NOT NULL THEN
    clean_phone := regexp_replace(NEW.phone, '\\D', '', 'g');
    IF EXISTS (
      SELECT 1 FROM public.account_tombstones 
      WHERE phone IS NOT NULL AND regexp_replace(phone, '\\D', '', 'g') = clean_phone
    ) THEN
      RAISE EXCEPTION 'ACCOUNT_TOMBSTONE_VIOLATION: Registration blocked. Phone % is associated with a terminated account.', NEW.phone;
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS tr_check_tombstone_ros_users ON public.ros_users;
CREATE TRIGGER tr_check_tombstone_ros_users
BEFORE INSERT ON public.ros_users
FOR EACH ROW EXECUTE FUNCTION public.check_registration_tombstone();

DO $$
BEGIN
  BEGIN
    DROP TRIGGER IF EXISTS tr_check_tombstone_auth_users ON auth.users;
    CREATE TRIGGER tr_check_tombstone_auth_users
    BEFORE INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.check_registration_tombstone();
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'auth.users trigger notice: %', SQLERRM;
  END;
END $$;

CREATE OR REPLACE FUNCTION public.admin_override_tombstone(target_identifier TEXT)
RETURNS BOOLEAN AS $$
DECLARE
  deleted_rows INT;
BEGIN
  DELETE FROM public.account_tombstones
  WHERE lower(email) = lower(target_identifier)
     OR phone = target_identifier
     OR user_id::text = target_identifier;
  GET DIAGNOSTICS deleted_rows = ROW_COUNT;
  RETURN deleted_rows > 0;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
