/**
 * Safe wrapper for CrazyGames SDK v3 lifecycle hooks.
 * No-ops gracefully when running locally or on non-CrazyGames hosts.
 */
export class CrazyGamesBridge {
  constructor() {
    this._initialized = false;
    this._isPlaying = false;
    this._initPromise = null;
  }

  _getSdk() {
    return typeof window !== 'undefined' ? window.CrazyGames?.SDK : null;
  }

  async init() {
    if (this._initialized) return;
    if (this._initPromise) return this._initPromise;

    this._initPromise = (async () => {
      const sdk = this._getSdk();
      if (!sdk || typeof sdk.init !== 'function') return;
      try {
        await sdk.init();
        this._initialized = true;
      } catch {
        // Ignore outside CrazyGames environment
      }
    })();

    return this._initPromise;
  }

  async loadingStart() {
    await this.init();
    const sdk = this._getSdk();
    try {
      sdk?.game?.loadingStart?.();
    } catch {
      // Ignore
    }
  }

  async loadingStop() {
    await this.init();
    const sdk = this._getSdk();
    try {
      sdk?.game?.loadingStop?.();
    } catch {
      // Ignore
    }
  }

  gameplayStart() {
    if (this._isPlaying) return;
    const sdk = this._getSdk();
    this._isPlaying = true;
    try {
      sdk?.game?.gameplayStart?.();
    } catch {
      // Ignore
    }
  }

  gameplayStop() {
    if (!this._isPlaying) return;
    const sdk = this._getSdk();
    this._isPlaying = false;
    try {
      sdk?.game?.gameplayStop?.();
    } catch {
      // Ignore
    }
  }

  happytime() {
    const sdk = this._getSdk();
    try {
      sdk?.game?.happytime?.();
    } catch {
      // Ignore
    }
  }
}
