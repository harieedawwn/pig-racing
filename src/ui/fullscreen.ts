/**
 * Auto-Fullscreen Controller for Swine Speedway (Desktop & Mobile Browsers + PWA).
 *
 * - Persists user FULLSCREEN ON / OFF preference in localStorage (default ON).
 * - Automatically requests Fullscreen API on the first user gesture (and re-enters
 *   on subsequent taps while preference is ON), silently ignoring rejections on
 *   unsupported platforms (e.g., iOS Safari or headless environments).
 * - Supports pressing 'F' on PC (outside text inputs) to toggle fullscreen cleanly.
 */

const FULLSCREEN_STORAGE_KEY = 'swine_speedway_fullscreen';

interface FullscreenDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface FullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

class FullscreenController {
  private autoEnabled = true;
  private initialized = false;
  private changeListeners = new Set<(enabled: boolean) => void>();

  constructor() {
    try {
      const saved = window.localStorage.getItem(FULLSCREEN_STORAGE_KEY);
      if (saved === '0') {
        this.autoEnabled = false;
      } else if (saved === '1') {
        this.autoEnabled = true;
      }
    } catch {
      this.autoEnabled = true;
    }
  }

  public isAutoEnabled(): boolean {
    return this.autoEnabled;
  }

  public isFullscreenActive(): boolean {
    const doc = document as FullscreenDocument;
    return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
  }

  public onPreferenceChange(cb: (enabled: boolean) => void): () => void {
    this.changeListeners.add(cb);
    return () => {
      this.changeListeners.delete(cb);
    };
  }

  private emitChange(): void {
    for (const cb of this.changeListeners) {
      cb(this.autoEnabled);
    }
  }

  public setAutoEnabled(enabled: boolean): void {
    this.autoEnabled = enabled;
    try {
      window.localStorage.setItem(FULLSCREEN_STORAGE_KEY, enabled ? '1' : '0');
    } catch {
      // Ignore storage failures
    }
    if (enabled) {
      this.requestFullscreenSafe();
    } else {
      this.exitFullscreenSafe();
    }
    this.emitChange();
  }

  public togglePreference(): boolean {
    this.setAutoEnabled(!this.autoEnabled);
    return this.autoEnabled;
  }

  public requestFullscreenSafe(): void {
    if (this.isFullscreenActive()) return;
    const el = document.documentElement as FullscreenElement | null;
    if (!el) return;
    try {
      if (typeof el.requestFullscreen === 'function') {
        const res = el.requestFullscreen({ navigationUI: 'hide' });
        if (res && typeof res.catch === 'function') {
          res.catch(() => {
            // Silently ignore unsupported/blocked fullscreen requests
          });
        }
      } else if (typeof el.webkitRequestFullscreen === 'function') {
        const res = el.webkitRequestFullscreen();
        if (res && typeof (res as Promise<void>).catch === 'function') {
          (res as Promise<void>).catch(() => {
            // Silently ignore unsupported/blocked fullscreen requests
          });
        }
      }
    } catch {
      // Silently ignore on iOS Safari / restricted sandboxes
    }
  }

  public exitFullscreenSafe(): void {
    if (!this.isFullscreenActive()) return;
    const doc = document as FullscreenDocument;
    try {
      if (typeof doc.exitFullscreen === 'function') {
        const res = doc.exitFullscreen();
        if (res && typeof res.catch === 'function') {
          res.catch(() => {
            // Ignore exit errors
          });
        }
      } else if (typeof doc.webkitExitFullscreen === 'function') {
        const res = doc.webkitExitFullscreen();
        if (res && typeof (res as Promise<void>).catch === 'function') {
          (res as Promise<void>).catch(() => {
            // Ignore exit errors
          });
        }
      }
    } catch {
      // Ignore exit errors
    }
  }

  private isTypingTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
  }

  public init(): void {
    if (this.initialized) return;
    this.initialized = true;

    const onPointerDown = (e: PointerEvent): void => {
      if (!this.autoEnabled) return;
      // Don't fight explicit clicks on the FULLSCREEN setting toggle itself
      if (e.target instanceof Element && e.target.closest('#btn-settings-fullscreen')) {
        return;
      }
      if (!this.isFullscreenActive()) {
        this.requestFullscreenSafe();
      }
    };

    const onKeyDown = (e: KeyboardEvent): void => {
      if (this.isTypingTarget(e.target)) return;

      if (
        (e.key === 'f' || e.key === 'F') &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        e.preventDefault();
        if (this.isFullscreenActive()) {
          this.setAutoEnabled(false);
        } else {
          this.setAutoEnabled(true);
        }
        return;
      }

      if (this.autoEnabled && e.key !== 'Escape' && !this.isFullscreenActive()) {
        this.requestFullscreenSafe();
      }
    };

    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('keydown', onKeyDown);
  }
}

export const fullscreenController = new FullscreenController();
