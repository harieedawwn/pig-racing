/**
 * History API Mobile Hardware / Gesture Back Navigation Controller.
 *
 * Intercepts Android hardware back & mobile swipe-back gestures via `popstate`
 * so players step backward naturally between in-game screens instead of abruptly
 * exiting the PWA.
 */

export type NavScreenId =
  | 'TITLE'
  | 'SETTINGS'
  | 'ROSTER'
  | 'TRACK_SCOUT'
  | 'CURTAIN'
  | 'BUILD_BARN'
  | 'RACE'
  | 'HEAT_RESULTS'
  | 'CUP_PODIUM';

interface SwineHistoryState {
  readonly swineNav: true;
  readonly screen: NavScreenId;
  readonly depth: number;
}

function isSwineState(state: unknown): state is SwineHistoryState {
  return (
    typeof state === 'object' &&
    state !== null &&
    (state as { swineNav?: unknown }).swineNav === true
  );
}

export class BackNavigationController {
  private depth = 1;
  private currentScreen: NavScreenId = 'TITLE';
  private initialized = false;
  private onBackHandler: (() => boolean) | null = null;
  private titleBackArmedUntil = 0;

  public init(onBack: () => boolean): void {
    this.onBackHandler = onBack;
    if (this.initialized) return;
    this.initialized = true;

    try {
      // Base guard state behind TITLE so a single accidental Back never exits immediately
      window.history.replaceState(
        { swineNav: true, screen: 'TITLE', depth: 0 } satisfies SwineHistoryState,
        '',
      );
      window.history.pushState(
        { swineNav: true, screen: 'TITLE', depth: 1 } satisfies SwineHistoryState,
        '',
      );
      this.depth = 1;
      this.currentScreen = 'TITLE';
    } catch {
      // Ignore restricted history API environments
    }

    window.addEventListener('popstate', this.handlePopState);
  }

  public getCurrentScreen(): NavScreenId {
    return this.currentScreen;
  }

  /**
   * Records a forward transition onto the browser History stack so mobile Back
   * cleanly pops back one step in-app.
   */
  public pushScreen(screen: NavScreenId): void {
    this.currentScreen = screen;
    this.titleBackArmedUntil = 0;
    try {
      this.depth += 1;
      window.history.pushState(
        { swineNav: true, screen, depth: this.depth } satisfies SwineHistoryState,
        '',
      );
    } catch {
      // Ignore history API restrictions
    }
  }

  /** Updates the logical screen marker when returning via in-app buttons or popstate. */
  public setScreen(screen: NavScreenId): void {
    this.currentScreen = screen;
    if (screen !== 'TITLE') {
      this.titleBackArmedUntil = 0;
    }
    try {
      const st = window.history.state;
      const curDepth = isSwineState(st) ? st.depth : this.depth;
      if (curDepth <= 0) {
        // Keep guard active so the next Back press is still intercepted
        this.depth = 1;
        window.history.pushState(
          { swineNav: true, screen, depth: 1 } satisfies SwineHistoryState,
          '',
        );
      } else {
        this.depth = curDepth;
        window.history.replaceState(
          { swineNav: true, screen, depth: curDepth } satisfies SwineHistoryState,
          '',
        );
      }
    } catch {
      // Ignore history API restrictions
    }
  }

  /**
   * Re-arms the current history entry when a Back press triggers an inline
   * confirmation prompt (e.g. EXIT? during a live race or BACK AGAIN on TITLE).
   */
  public stayOnCurrentScreen(): void {
    try {
      this.depth = Math.max(1, this.depth);
      window.history.pushState(
        { swineNav: true, screen: this.currentScreen, depth: this.depth } satisfies SwineHistoryState,
        '',
      );
    } catch {
      // Ignore history API restrictions
    }
  }

  public isTitleBackArmed(): boolean {
    return performance.now() < this.titleBackArmedUntil;
  }

  public armTitleBackGuard(windowMs = 2000): void {
    this.titleBackArmedUntil = performance.now() + windowMs;
    this.stayOnCurrentScreen();
  }

  public clearTitleBackGuard(): void {
    this.titleBackArmedUntil = 0;
  }

  private handlePopState = (e: PopStateEvent): void => {
    if (isSwineState(e.state)) {
      this.depth = e.state.depth;
    } else {
      this.depth = Math.max(0, this.depth - 1);
    }

    if (!this.onBackHandler) return;
    const handled = this.onBackHandler();
    if (!handled) {
      // User confirmed exit on TITLE within 2s — allow browser back naturally
      return;
    }
  };

  public destroy(): void {
    window.removeEventListener('popstate', this.handlePopState);
    this.initialized = false;
  }
}

export const backNavigation = new BackNavigationController();
