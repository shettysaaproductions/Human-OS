import { supabaseAdmin } from '../../lib/supabase';
import { DeviceKind } from './types';

export interface PairedDeviceInput {
  deviceId: string;
  name: string;
  kind: DeviceKind;
  platform: string;
  osVersion?: string | null;
  appVersion?: string | null;
}

export class PairedDeviceService {
  async register(ownerId: string, input: PairedDeviceInput) {
    const now = new Date().toISOString();
    const row = {
      device_id: input.deviceId,
      user_id: ownerId,
      name: input.name.trim(),
      kind: input.kind,
      platform: input.platform,
      os_version: input.osVersion ?? null,
      app_version: input.appVersion ?? null,
      last_seen_at: now,
      revoked_at: null,
    };

    const inserted = await supabaseAdmin
      .from('nova_paired_devices')
      .insert(row)
      .select('device_id, name, kind, platform, os_version, app_version, created_at, last_seen_at, revoked_at')
      .maybeSingle();

    if (!inserted.error) return inserted.data;
    if (inserted.error.code !== '23505') {
      throw new Error(`Unable to register device: ${inserted.error.message}`);
    }

    const existing = await supabaseAdmin
      .from('nova_paired_devices')
      .select('user_id')
      .eq('device_id', input.deviceId)
      .maybeSingle();

    if (existing.error) throw new Error(`Unable to verify device ownership: ${existing.error.message}`);
    if (!existing.data || existing.data.user_id !== ownerId) {
      throw new Error('This device identity is already bound to another account.');
    }

    const updated = await supabaseAdmin
      .from('nova_paired_devices')
      .update({ ...row, revoked_at: null })
      .eq('device_id', input.deviceId)
      .eq('user_id', ownerId)
      .select('device_id, name, kind, platform, os_version, app_version, created_at, last_seen_at, revoked_at')
      .single();

    if (updated.error) throw new Error(`Unable to refresh paired device: ${updated.error.message}`);
    return updated.data;
  }

  async listForOwner(ownerId: string) {
    const { data, error } = await supabaseAdmin
      .from('nova_paired_devices')
      .select('device_id, name, kind, platform, os_version, app_version, created_at, last_seen_at, revoked_at')
      .eq('user_id', ownerId)
      .is('revoked_at', null)
      .order('last_seen_at', { ascending: false });

    if (error) throw new Error(`Unable to list paired devices: ${error.message}`);
    return data ?? [];
  }

  async revoke(ownerId: string, deviceId: string) {
    const { data, error } = await supabaseAdmin
      .from('nova_paired_devices')
      .update({ revoked_at: new Date().toISOString() })
      .eq('device_id', deviceId)
      .eq('user_id', ownerId)
      .is('revoked_at', null)
      .select('device_id')
      .maybeSingle();

    if (error) throw new Error(`Unable to revoke device: ${error.message}`);
    return Boolean(data);
  }
}

export const pairedDeviceService = new PairedDeviceService();
