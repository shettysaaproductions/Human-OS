import * as SecureStore from 'expo-secure-store';

export interface OutreachCheckInState {
  msgId: string;
  count: number;
  lastRunAt: number;
  todayDate: string;
  todayCount: number;
}

const STORAGE_KEY = 'humanOs_outreachCheckInState';

function getTodayString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

let memoryCache: OutreachCheckInState = {
  msgId: '',
  count: 0,
  lastRunAt: 0,
  todayDate: getTodayString(),
  todayCount: 0,
};

let isInitialized = false;

export const outreachCheckInService = {
  /**
   * Loads the current outreach state from SecureStore across app restarts.
   * Automatically resets todayCount when local date changes.
   */
  async loadState(): Promise<OutreachCheckInState> {
    const today = getTodayString();
    try {
      const raw = await SecureStore.getItemAsync(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<OutreachCheckInState>;
        const state: OutreachCheckInState = {
          msgId: parsed.msgId || '',
          count: typeof parsed.count === 'number' ? parsed.count : 0,
          lastRunAt: typeof parsed.lastRunAt === 'number' ? parsed.lastRunAt : 0,
          todayDate: parsed.todayDate || today,
          todayCount: typeof parsed.todayCount === 'number' ? parsed.todayCount : 0,
        };

        // Reset daily count if date has changed across midnight
        if (state.todayDate !== today) {
          state.todayDate = today;
          state.todayCount = 0;
          await this.saveState(state);
        }

        memoryCache = state;
        isInitialized = true;
        return state;
      }
    } catch (err) {
      console.warn('[OutreachCheckInService] Failed to load from SecureStore:', err);
    }

    const defaultState: OutreachCheckInState = {
      msgId: '',
      count: 0,
      lastRunAt: 0,
      todayDate: today,
      todayCount: 0,
    };
    memoryCache = defaultState;
    isInitialized = true;
    return defaultState;
  },

  /**
   * Persists the given state to SecureStore and updates the in-memory cache.
   */
  async saveState(state: OutreachCheckInState): Promise<void> {
    memoryCache = { ...state };
    try {
      await SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.warn('[OutreachCheckInService] Failed to persist to SecureStore:', err);
    }
  },

  /**
   * Fast synchronous read of the in-memory cached state.
   */
  getCachedState(): OutreachCheckInState {
    const today = getTodayString();
    if (memoryCache.todayDate !== today) {
      memoryCache.todayDate = today;
      memoryCache.todayCount = 0;
    }
    return memoryCache;
  },

  /**
   * Records a completed check-in execution (1 or 2) for a given message ID.
   * Increments todayCount, updates lastRunAt, and writes immediately to SecureStore.
   */
  async recordCheckIn(msgId: string, count: number): Promise<OutreachCheckInState> {
    const current = await this.loadState();
    const today = getTodayString();
    const newTodayCount = (current.todayDate === today ? current.todayCount : 0) + 1;

    const updated: OutreachCheckInState = {
      msgId,
      count,
      lastRunAt: Date.now(),
      todayDate: today,
      todayCount: newTodayCount,
    };

    await this.saveState(updated);
    return updated;
  },

  /**
   * Resets check-in count for a new message while preserving today's count.
   */
  async resetForNewMessage(msgId: string): Promise<OutreachCheckInState> {
    const current = await this.loadState();
    const today = getTodayString();
    const preservedTodayCount = current.todayDate === today ? current.todayCount : 0;

    const updated: OutreachCheckInState = {
      msgId,
      count: 0,
      lastRunAt: 0,
      todayDate: today,
      todayCount: preservedTodayCount,
    };

    await this.saveState(updated);
    return updated;
  },

  /**
   * Returns today's check-in count.
   */
  async getTodayCheckInCount(): Promise<number> {
    const state = await this.loadState();
    return state.todayCount;
  },
};
