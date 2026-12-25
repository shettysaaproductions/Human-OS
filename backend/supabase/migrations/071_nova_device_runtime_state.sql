-- 071: Durable per-account Nova device emergency-stop state.
-- Server-side service-role access only; account IDs come from authenticated middleware.
CREATE TABLE IF NOT EXISTS public.nova_device_runtime_state (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  agent_stopped BOOLEAN NOT NULL DEFAULT false,
  stopped_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT nova_device_runtime_stop_timestamp CHECK (
    (agent_stopped = true AND stopped_at IS NOT NULL) OR
    (agent_stopped = false AND stopped_at IS NULL)
  )
);

ALTER TABLE public.nova_device_runtime_state ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS nova_device_runtime_state_service_all ON public.nova_device_runtime_state;
CREATE POLICY nova_device_runtime_state_service_all
  ON public.nova_device_runtime_state FOR ALL
  TO service_role USING (true) WITH CHECK (true);
REVOKE ALL ON public.nova_device_runtime_state FROM anon;
REVOKE ALL ON public.nova_device_runtime_state FROM authenticated;

NOTIFY pgrst, 'reload schema';
