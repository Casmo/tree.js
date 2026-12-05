// The Showcase's auto-cycle: until the visitor first interacts, the forest steps through the Styles
// every ~8 s, then it stays on the visitor's pick for good. Plain timers and events, no three.js.
import { STYLE_NAMES, type StyleName } from '@casmo/tree.js';

/** How long each Style stays on show while auto-cycling, in milliseconds. */
export const SHOWCASE_CYCLE_MS = 8000;

/** The Style after `style`, in the library order (wrapping round). */
export function nextStyle(style: StyleName): StyleName {
  return STYLE_NAMES[(STYLE_NAMES.indexOf(style) + 1) % STYLE_NAMES.length]!;
}

export interface AutoCycle {
  /** False once stopped (it never restarts). */
  readonly running: boolean;
  /** Stops cycling for good; a Style being switched to still finishes, but no other follows. */
  stop(): void;
}

export interface AutoCycleOptions {
  /** The Style on show when the cycle starts. */
  start: StyleName;
  /** Milliseconds each Style stays on show (default {@link SHOWCASE_CYCLE_MS}). */
  interval?: number;
  /** Shows a Style; the next interval starts once it resolves (or fails). */
  show: (style: StyleName) => void | Promise<void>;
}

/** Starts cycling from `start`: every interval it shows the next Style. */
export function startAutoCycle({ start, interval = SHOWCASE_CYCLE_MS, show }: AutoCycleOptions): AutoCycle {
  let running = true;
  let current = start;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = () => {
    timer = setTimeout(async () => {
      current = nextStyle(current);
      try {
        await show(current);
      } catch {
        // The next Style may well work: keep cycling.
      }
      if (running) schedule();
    }, interval);
  };
  schedule();
  return {
    get running() {
      return running;
    },
    stop() {
      running = false;
      clearTimeout(timer);
    },
  };
}

/** The events that count as the visitor interacting (a pointer that only moves, i.e. hovering, does not). */
export const INTERACTION_EVENTS = ['pointerdown', 'touchstart', 'keydown', 'wheel'] as const;

/** Calls `callback` once, on the first interaction on `target`; returns a function that stops watching. */
export function watchFirstInteraction(target: EventTarget, callback: (event: Event) => void): () => void {
  const options = { capture: true, passive: true };
  const cancel = () => {
    for (const type of INTERACTION_EVENTS) target.removeEventListener(type, listener, options);
  };
  function listener(event: Event): void {
    cancel();
    callback(event);
  }
  for (const type of INTERACTION_EVENTS) target.addEventListener(type, listener, options);
  return cancel;
}
