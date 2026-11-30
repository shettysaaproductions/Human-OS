import {
  determineUserProfile,
  resolveRoutingProfile,
  isNvidiaPrimaryDisabled,
  triggerNvidiaCircuitBreaker,
  resetNvidiaCircuitBreaker,
  getNvidiaCircuitStatus,
  getNvidiaRoutingStatus,
} from '../nvidia';
import { MEMORY_JOB_TYPES } from '../../services/QueueService';

describe('NVIDIA routing profiles', () => {
  it('routes a reflex message to USER_FAST / Frontal', () => {
    const profile = determineUserProfile('hey');
    expect(profile).toBe('USER_FAST');
    expect(resolveRoutingProfile(profile).region).toBe('frontal');
  });

  it('routes an explicit multi-step analysis to USER_DEEP / Deep Cortex', () => {
    const profile = determineUserProfile('Analyze these two approaches step-by-step and compare their trade-offs.');
    expect(profile).toBe('USER_DEEP');
    expect(resolveRoutingProfile(profile).region).toBe('deepCortex');
  });

  it('does not escalate ordinary references to plans or projects', () => {
    expect(determineUserProfile('My project plan is going okay today.')).toBe('USER_FAST');
  });

  it('keeps extraction capabilities on the active model (post 410 migration)', () => {
    for (const profile of ['MEMORY', 'SUBCONSCIOUS', 'CRITICAL_ACTION', 'TIMEOUT_FALLBACK'] as const) {
      expect(resolveRoutingProfile(profile).model).toBe('meta/llama-3.3-70b-instruct');
    }
  });

  it('allows consolidated memory jobs to be claimed by memoryQueue', () => {
    expect(MEMORY_JOB_TYPES).toContain('extract_all_memories');
  });

  describe('NVIDIA Circuit Breaker & Failover', () => {
    beforeEach(() => {
      resetNvidiaCircuitBreaker();
      delete process.env.NVIDIA_PRIMARY_DISABLED;
    });

    afterEach(() => {
      resetNvidiaCircuitBreaker();
      delete process.env.NVIDIA_PRIMARY_DISABLED;
    });

    it('trips circuit breaker immediately when receiving 410 Gone', () => {
      expect(isNvidiaPrimaryDisabled()).toBe(false);
      triggerNvidiaCircuitBreaker(410, 'Model retired');
      expect(isNvidiaPrimaryDisabled()).toBe(true);
      const status = getNvidiaCircuitStatus();
      expect(status.circuitOpen).toBe(true);
      expect(status.reason).toContain('HTTP 410');
    });

    it('trips circuit breaker on 401 Unauthorized and 403 Forbidden', () => {
      triggerNvidiaCircuitBreaker(401, 'Invalid API Key');
      expect(isNvidiaPrimaryDisabled()).toBe(true);
      resetNvidiaCircuitBreaker();
      expect(isNvidiaPrimaryDisabled()).toBe(false);

      triggerNvidiaCircuitBreaker(403, 'Permission denied');
      expect(isNvidiaPrimaryDisabled()).toBe(true);
    });

    it('respects NVIDIA_PRIMARY_DISABLED environment variable', () => {
      process.env.NVIDIA_PRIMARY_DISABLED = 'true';
      expect(isNvidiaPrimaryDisabled()).toBe(true);
      const status = getNvidiaRoutingStatus();
      expect(status.primaryDisabled).toBe(true);
      expect(status.circuitOpen).toBe(true);
    });
  });
});
