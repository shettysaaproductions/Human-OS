import { logger } from './logger';

export class GeminiPool {
  private keys: string[] = [];
  private currentIndex: number = 0;

  constructor() {
    this.refreshKeys();
  }

  /**
   * Loads keys from GEMINI_API_KEY, numbered GEMINI_API_KEY_*, and GEMINI_API_KEYS (comma separated)
   */
  public refreshKeys() {
    const keySet = new Set<string>();
    
    // Add primary key if exists
    if (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim() !== '') {
      keySet.add(process.env.GEMINI_API_KEY.trim());
    }

    // Add numbered keys (e.g. GEMINI_API_KEY_1 through GEMINI_API_KEY_10)
    for (let i = 1; i <= 10; i++) {
      const k = process.env[`GEMINI_API_KEY_${i}`];
      if (k && k.trim() !== '') {
        keySet.add(k.trim());
      }
    }

    // Add keys from comma-separated list
    if (process.env.GEMINI_API_KEYS) {
      const keys = process.env.GEMINI_API_KEYS.split(',').map(k => k.trim()).filter(k => k.length > 0);
      keys.forEach(k => keySet.add(k));
    }

    this.keys = Array.from(keySet);
    if (this.keys.length > 0) {
      logger.info(`[GeminiPool] Initialized with ${this.keys.length} API key(s).`);
    } else {
      logger.warn('[GeminiPool] No Gemini API keys found in environment variables.');
    }
  }

  /**
   * Returns the next API key in a round-robin fashion.
   * Returns null if no keys are available.
   */
  public getNextKey(): string | null {
    if (this.keys.length === 0) {
      this.refreshKeys();
      if (this.keys.length === 0) return null;
    }
    
    const key = this.keys[this.currentIndex];
    this.currentIndex = (this.currentIndex + 1) % this.keys.length;
    return key;
  }

  public hasKeys(): boolean {
    if (this.keys.length === 0) {
      this.refreshKeys();
    }
    return this.keys.length > 0;
  }

  public getKeyCount(): number {
    if (this.keys.length === 0) {
      this.refreshKeys();
    }
    return this.keys.length;
  }
}

export const geminiPool = new GeminiPool();
