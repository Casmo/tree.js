import type { Object3D } from 'three/webgpu';
import type { ClimberDefinition } from '../definition';
import { climberSteps, type ClimberBuild, type ClimberJob, type ClimberMode, type HostChange, type Routing } from '../generator';
import { hostContext, type Host } from '../host';
import { HostWatch } from '../host/watch';

/**
 * Where a Re-route's {@link ClimberJob} runs (ADR 0030): the time-sliced main thread ({@link timeSlicedRunner}),
 * or a Web Worker. Every runner gives the same build for the same job.
 */
export interface RerouteRunner {
  /** Runs a job; resolves with its build, or rejects once `signal` aborts (the result is then never used). */
  run(job: ClimberJob, signal: AbortSignal): Promise<ClimberBuild>;
}

/** How long one slice of a time-sliced Re-route may run, milliseconds. */
export const SLICE_MS = 1.5;

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** The next slice: on the next frame in a browser, on the next task elsewhere (Node, tests). */
function nextSlice(callback: () => void): void {
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => callback());
  else setTimeout(callback, 0);
}

/** Runs a job on the main thread, about {@link SLICE_MS} per frame, a Strand at a time. */
export function timeSlicedRunner(): RerouteRunner {
  return {
    run(job, signal) {
      return new Promise((resolve, reject) => {
        const steps = climberSteps(job);
        const slice = () => {
          if (signal.aborted) return reject(signal.reason);
          const end = now() + SLICE_MS;
          try {
            for (;;) {
              const next = steps.next();
              if (next.done) return resolve(next.value);
              if (now() >= end) break;
            }
          } catch (error) {
            return reject(error);
          }
          nextSlice(slice);
        };
        nextSlice(slice);
      });
    },
  };
}

/** While a Host keeps changing (dragged), a Re-route starts at most this often, milliseconds. */
export const THROTTLE_MS = 120;

/** What a {@link ClimberRerouter} works for: a Climber Plant. */
export interface RerouteSettings {
  definition: ClimberDefinition;
  seed: number;
  reach?: number;
  mode?: ClimberMode;
  /** Whether the Host Watch looks every frame (`watchHost`). */
  watch: boolean;
  runner: RerouteRunner;
  /**
   * Puts a build in place and plays its transition; resolves once the transition is over. Called only with
   * builds for the Host as it is (stale ones are dropped).
   */
  commit: (build: ClimberBuild) => Promise<void>;
}

/**
 * A Climber's Re-routes (ADR 0029, ADR 0030): the Host Watch, changes reported by the app, and the replays
 * they start. Changes are merged while a Re-route waits or runs (one follow-up for all of them, from the Host
 * as it is then); a Re-route starts at most every {@link THROTTLE_MS} while a Host keeps changing, and a result
 * for a Host that was swapped meanwhile is dropped. Once the Host settles, the Climber equals a fresh one.
 */
export class ClimberRerouter {
  private host: Host | undefined;
  private watch: HostWatch;
  private routing: Routing;
  /** The changes not yet in a Re-route: `all` routes afresh (a new Host). */
  private pending: HostChange | 'all' | null = null;
  private running: AbortController | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private transitions = 0;
  private lastStart = -Infinity;
  private waiters: (() => void)[] = [];
  private disposed = false;

  constructor(
    private readonly plant: Object3D,
    host: Host | undefined,
    routing: Routing,
    private readonly settings: RerouteSettings,
  ) {
    this.host = host;
    this.routing = routing;
    this.watch = new HostWatch(host, plant);
  }

  /** True while a Host change waits for, or is in, a Re-route. */
  get rerouting(): boolean {
    return this.pending !== null || this.running !== null || this.timer !== null;
  }

  /** Resolves once no Re-route waits or runs and no transition plays. */
  get settled(): Promise<void> {
    if (this.idle) return Promise.resolve();
    return new Promise((resolve) => this.waiters.push(resolve));
  }

  private get idle(): boolean {
    return !this.rerouting && this.transitions === 0;
  }

  /** The Host Watch's look, once per frame the Climber is drawn. */
  beforeRender(): void {
    if (!this.settings.watch || this.disposed) return;
    const change = this.watch.changed();
    if (change) this.request(change);
  }

  /** `climber.hostChanged(object?)`: what the watch cannot see. */
  hostChanged(object?: Object3D): void {
    const change = object ? this.watch.objectChanged(object) : this.watch.changed();
    // Reported, so re-routed even when the watch saw nothing (it then replays nothing).
    this.request(change ?? { surfaces: [], points: [] });
  }

  /** `climber.setHost(host)`: routes afresh on the new Host, dropping a Re-route on the old one. */
  setHost(host: Host | undefined): void {
    this.host = host;
    this.watch = new HostWatch(host, this.plant);
    this.running?.abort();
    this.running = null;
    this.pending = 'all';
    this.schedule();
  }

  dispose(): void {
    this.disposed = true;
    this.running?.abort();
    if (this.timer) clearTimeout(this.timer);
    this.running = null;
    this.timer = null;
    this.pending = null;
  }

  private request(change: HostChange): void {
    if (this.disposed) return;
    this.pending = merge(this.pending, change);
    this.schedule();
  }

  private schedule(): void {
    if (this.running || this.timer || this.disposed) return;
    if (!this.pending) return this.checkSettled();
    // At once for a single change; throttled while the Host keeps changing.
    this.timer = setTimeout(() => this.start(), Math.max(0, this.lastStart + THROTTLE_MS - now()));
  }

  private start(): void {
    this.timer = null;
    // Whatever moved since the last look joins this Re-route: its job reads the Host as it is now.
    if (this.settings.watch && this.pending !== 'all') {
      const change = this.watch.changed();
      if (change) this.pending = merge(this.pending, change);
    }
    const change = this.pending;
    this.pending = null;
    if (!change) return this.checkSettled();
    this.lastStart = now();
    const { definition, seed, reach, mode, runner } = this.settings;
    const context = { ...hostContext(this.host, this.plant), reach, mode };
    const job: ClimberJob = { definition, seed, context, ...(change !== 'all' && { replay: { routing: this.routing, change } }) };
    const controller = new AbortController();
    this.running = controller;
    runner.run(job, controller.signal).then(
      (build) => {
        if (this.running !== controller) return; // stale: the Host was swapped meanwhile
        this.running = null;
        this.routing = build.routing;
        this.transitions++;
        void this.settings.commit(build).finally(() => {
          this.transitions--;
          this.checkSettled();
        });
        this.schedule();
      },
      (error: unknown) => {
        if (this.running !== controller) return;
        this.running = null;
        console.error('tree.js: a Climber Re-route failed', error);
        this.schedule();
      },
    );
  }

  private checkSettled(): void {
    if (!this.idle) return;
    const waiters = this.waiters;
    this.waiters = [];
    for (const resolve of waiters) resolve();
  }
}

/** Two changes as one: the union of their regions (`all` absorbs everything). */
function merge(a: HostChange | 'all' | null, b: HostChange): HostChange | 'all' {
  if (a === 'all') return a;
  if (!a) return b;
  return { surfaces: [...a.surfaces, ...b.surfaces], points: [...a.points, ...b.points] };
}
