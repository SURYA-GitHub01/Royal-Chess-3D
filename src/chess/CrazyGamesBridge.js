/**
 * Safe wrapper for CrazyGames SDK v3 lifecycle hooks.
 * No-ops gracefully when running locally or on non-CrazyGames hosts.
 */
export class CrazyGamesBridge {
  constructor() {
    this._initialized = false;
    this._isPlaying = false;
    this._loadingStopped = false;
    this._initPromise = null;
  }

  _getSdk() {
    return typeof window !== 'undefined' ? window.CrazyGames?.SDK : null;
  }

  async _waitForSdk(timeoutMs = 3000) {
    if (this._getSdk()) return this._getSdk();
    if (typeof document === 'undefined') return null;

    const start = Date.now();
    while (!this._getSdk() && Date.now() - start < timeoutMs) {
      await new Promise((r) => setTimeout(r, 50));
    }
    return this._getSdk();
  }

  async init() {
    if (this._initialized) return;
    if (this._initPromise) return this._initPromise;

    this._initPromise = (async () => {
      const sdk = await this._waitForSdk();
      if (!sdk || typeof sdk.init !== 'function') {
        this._initPromise = null;
        return;
      }
      try {
        await sdk.init();
        this._initialized = true;
      } catch {
        this._initPromise = null;
      }
    })();

    return this._initPromise;
  }

  async loadingStart() {
    await this.init();
    if (this._loadingStopped) return;
    const sdk = this._getSdk();
    try {
      sdk?.game?.loadingStart?.();
    } catch {
      // Ignore
    }
  }

  async loadingStop() {
    this._loadingStopped = true;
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

  getSavedItem(key) {
    const sdk = this._getSdk();
    if (this._initialized && sdk?.data && typeof sdk.data.getItem === 'function') {
      try {
        const val = sdk.data.getItem(key);
        if (val !== null && val !== undefined) return val;
      } catch {
        // Ignore if Progress Save toggle is disabled or unavailable
      }
    }
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  setSavedItem(key, value) {
    const str = String(value);
    const sdk = this._getSdk();
    if (this._initialized && sdk?.data && typeof sdk.data.setItem === 'function') {
      try {
        sdk.data.setItem(key, str);
        return;
      } catch {
        // Fall back to localStorage if Progress Save toggle is disabled or unavailable
      }
    }
    try {
      window.localStorage.setItem(key, str);
    } catch {
      // Ignore sandboxed storage restrictions
    }
  }

  isAudioMutedByPlatform() {
    const sdk = this._getSdk();
    try {
      return Boolean(sdk?.game?.settings?.muteAudio);
    } catch {
      return false;
    }
  }

  onSettingsChange(callback) {
    const sdk = this._getSdk();
    if (!sdk?.game || typeof sdk.game.addSettingsChangeListener !== 'function') {
      return () => {};
    }
    const listener = (settings) => callback?.(settings || {});
    try {
      sdk.game.addSettingsChangeListener(listener);
      return () => {
        try {
          sdk.game.removeSettingsChangeListener?.(listener);
        } catch {
          // Ignore
        }
      };
    } catch {
      return () => {};
    }
  }

  async requestRewardedAd({ onStart, onEnd } = {}) {
    await this.init();
    const sdk = this._getSdk();
    if (!sdk?.ad || typeof sdk.ad.requestAd !== 'function') {
      return { rewarded: false, reason: 'unavailable' };
    }

    const wasPlaying = this._isPlaying;
    return new Promise((resolve) => {
      let settled = false;
      const finish = (result) => {
        if (settled) return;
        settled = true;
        try {
          onEnd?.();
        } finally {
          if (wasPlaying) this.gameplayStart();
          resolve(result);
        }
      };

      try {
        sdk.ad.requestAd('rewarded', {
          adStarted: () => {
            if (wasPlaying) this.gameplayStop();
            onStart?.();
          },
          adFinished: () => {
            finish({ rewarded: true });
          },
          adError: (error) => {
            finish({ rewarded: false, reason: error?.code || 'error' });
          },
        });
      } catch {
        finish({ rewarded: false, reason: 'error' });
      }
    });
  }
}
