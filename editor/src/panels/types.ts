import type { Habit } from '@casmo/tree.js';
import type { Preview } from '../preview';
import type { EditorStore } from '../store';

/** What every panel gets: the store (read + write), the preview, and a place to report problems. */
export interface PanelContext {
  store: EditorStore;
  preview: Preview;
  /** Shows a message in the status line (null clears it). */
  report(message: string | null): void;
}

/** One section of the sidebar. Panels only talk to each other through the store. */
export interface Panel {
  id: string;
  title: string;
  /** The Habits the panel applies to (ADR 0038); it is hidden for any other. Absent: every Habit. */
  habits?: readonly Habit[];
  render(context: PanelContext): HTMLElement;
}
