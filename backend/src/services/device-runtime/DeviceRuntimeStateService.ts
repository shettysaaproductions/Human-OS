import { supabaseAdmin } from '../../lib/supabase';

export interface DeviceRuntimeAccountState {
  agentStopped: boolean;
  stoppedAt: string | null;
}

/**
 * Durable account-level emergency-stop flag.
 * Device adapters remain process-local; this service only persists the
 * account safety state so it survives API restarts and can be read by
 * every backend instance.
 */
export class DeviceRuntimeStateService {
  async getForOwner(ownerId: string): Promise<DeviceRuntimeAccountState> {
    const { data, error } = await supabaseAdmin
      .from('nova_device_runtime_state')
      .select('agent_stopped, stopped_at')
      .eq('user_id', ownerId)
      .maybeSingle();

    if (error) throw new Error(`Unable to read device runtime state: ${error.message}`);
    return {
      agentStopped: data?.agent_stopped === true,
      stoppedAt: data?.stopped_at ?? null,
    };
  }

  async stopOwner(ownerId: string): Promise<DeviceRuntimeAccountState> {
    const stoppedAt = new Date().toISOString();
    const { error } = await supabaseAdmin
      .from('nova_device_runtime_state')
      .upsert({
        user_id: ownerId,
        agent_stopped: true,
        stopped_at: stoppedAt,
        updated_at: stoppedAt,
      }, { onConflict: 'user_id' });

    if (error) throw new Error(`Unable to persist device emergency stop: ${error.message}`);
    return { agentStopped: true, stoppedAt };
  }

  async reactivateOwner(ownerId: string): Promise<DeviceRuntimeAccountState> {
    const updatedAt = new Date().toISOString();
    const { error } = await supabaseAdmin
      .from('nova_device_runtime_state')
      .upsert({
        user_id: ownerId,
        agent_stopped: false,
        stopped_at: null,
        updated_at: updatedAt,
      }, { onConflict: 'user_id' });

    if (error) throw new Error(`Unable to persist device reactivation: ${error.message}`);
    return { agentStopped: false, stoppedAt: null };
  }
}

export const deviceRuntimeStateService = new DeviceRuntimeStateService();
