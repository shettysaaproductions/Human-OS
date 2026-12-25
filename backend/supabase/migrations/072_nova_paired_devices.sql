-- 072: Durable account-scoped Nova device identities.
-- The API binds device IDs to the authenticated account; clients never choose user_id.
CREATE TABLE IF NOT EXISTS public.nova_paired_devices (
  device_id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  kind TEXT NOT NULL CHECK (kind IN ('phone','desktop','smart_display','robot','smart_accessory','appliance','embedded')),
  platform TEXT NOT NULL CHECK (char_length(platform) BETWEEN 1 AND 32),
  os_version TEXT,
  app_version TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS nova_paired_devices_user_active_idx
  ON public.nova_paired_devices (user_id, last_seen_at DESC)
  WHERE revoked_at IS NULL;

ALTER TABLE public.nova_paired_devices ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS nova_paired_devices_service_all ON public.nova_paired_devices;
CREATE POLICY nova_paired_devices_service_all
  ON public.nova_paired_devices FOR ALL TO service_role
  USING (true) WITH CHECK (true);
REVOKE ALL ON public.nova_paired_devices FROM anon;
REVOKE ALL ON public.nova_paired_devices FROM authenticated;

NOTIFY pgrst, 'reload schema';
