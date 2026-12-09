import type { Object3D } from 'three/webgpu';
import type { ClimberDefinition } from '../definition';
import { climberSteps, type ClimberBuild, type ClimberMode, type HostChange, type Replay, type Routing } from '../generator';
import { hostContext, type Host } from '../host';
import { HostSnapshots } from '../host/snapshot';
import { HostWatch } from '../host/watch';
import { fromBuildData, type RerouteMessage, type RerouteReply } from './reroute-work';

/** One Re-route to run: the Climber, its Host as it is when the Re-route starts, and what to replay. */
export interface RerouteRequest {
  definition: ClimberDefinition;
  seed: number;
  reach?: number;
  mode?: ClimberMode;
  host: Host | undefined;
  /** The Climber: the Host is read in its space. */
  climber: Object3D;
  /** Replay this routing per Strand where the Host changed; absent = route afresh. */
  replay?: Replay;
}

/**
 * Where a Re-route runs (ADR 0030): the time-sliced main thread ({@link timeSlicedRunner}) or a Web Worker
 * ({@link workerRunner}). Every runner reads the Host when `run` is called and gives the same build for the
 * same request: both run the same `climberSteps` on the same Host queries.
 */
export interface RerouteRunner {
  /** Runs a Re-route; resolves with its build, or rejects once `signal` aborts (the result is then never used). */
  run(request: RerouteRequest, signal: AbortSignal): Promise<ClimberBuild>;
  /** Frees what the runner holds (its Worker). */
  dispose?(): void;
}

/** How long one slice of a time-sliced Re-route may run, milliseconds. */
export const SLICE_MS = 1.5;

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** The next slice: on the next frame in a browser, on the next task elsewhere (Node, tests). */
function nextSlice(callback: () => void): void {
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => callback());
  else setTimeout(callback, 0);
}

/** Runs Re-routes on the main thread, about {@link SLICE_MS} per frame, a Strand at a time. */
export function timeSlicedRunner(): RerouteRunner {
  return {
    run(request, signal) {
      const { definition, seed, reach, mode, host, climber, replay } = request;
      const context = { ...hostContext(host, climber), reach, mode };
      return new Promise((resolve, reject) => {
        const steps = climberSteps({ definition, seed, context, ...(replay && { replay }) });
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

/** What {@link workerRunner} needs of a Worker (a DOM `Worker`, or a stand-in in tests). */
export interface RerouteWorker {
  postMessage(message: RerouteMessage, transfer: Transferable[]): void;
  addEventListener(type: 'message', listener: (event: { data: RerouteReply }) => void): void;
  addEventListener(type: 'error' | 'messageerror', listener: (event: unknown) => void): void;
  terminate(): void;
}

/** The Re-route Worker of the library (null where there are no Workers, as in Node). */
function rerouteWorker(): RerouteWorker | null {
  if (typeof Worker === 'undefined') return null;
  // Written out so bundlers (Vite, webpack, Rollup plugins) find and bundle the Worker module.
  return new Worker(new URL('./reroute.worker.ts', import.meta.url), { type: 'module', name: 'tree.js Re-route' }) as RerouteWorker;
}

/** What {@link workerRunner} takes. */
export interface WorkerRunnerOptions {
  /** Whether builds need their Light level (the Climber has Detail Levels): the Worker then makes it too. */
  light: boolean;
  /** Makes the Worker (default: the library's own); null or a throw = no Worker. */
  createWorker?: () => RerouteWorker | null;
  /** Where Re-routes run without a Worker (default {@link timeSlicedRunner}). */
  fallback?: RerouteRunner;
}

interface WorkerJob {
  request: RerouteRequest;
  signal: AbortSignal;
  resolve: (build: ClimberBuild | Promise<ClimberBuild>) => void;
  reject: (reason: unknown) => void;
}

/**
 * Runs Re-routes in a Web Worker (ADR 0030), made on the first Re-route, one per Climber. The Host goes as a
 * {@link HostSnapshots} snapshot: its vertices only when they changed since the Worker got them, and a routing
 * the Worker made itself goes back by id. Where there are no Workers (Node, tests), the Worker cannot be made,
 * or it fails to load (a bundler that cannot bundle it), Re-routes fall back on `fallback`, the time-sliced main
 * thread, with one console warning for a Worker that failed. Results equal the main thread's.
 */
export function workerRunner(options: WorkerRunnerOptions): RerouteRunner {
  const fallback = options.fallback ?? timeSlicedRunner();
  const createWorker = options.createWorker ?? rerouteWorker;
  const snapshots = new HostSnapshots();
  /** Routings the Worker made, by the job that made them. */
  const made = new WeakMap<Routing, number>();
  const jobs = new Map<number, WorkerJob>();
  let worker: RerouteWorker | null | undefined;
  let broken = false;
  let nextId = 1;

  /** Gives up on the Worker: every job waiting for it, and every later one, runs on `fallback`. */
  const fail = (reason: unknown) => {
    if (broken) return;
    broken = true;
    if (reason !== undefined) console.warn('tree.js: the Re-route Worker could not run, so Re-routes run time-sliced on the main thread', reason);
    worker?.terminate();
    worker = null;
    const waiting = [...jobs.values()];
    jobs.clear();
    for (const job of waiting) job.resolve(fallback.run(job.request, job.signal));
  };

  const start = (): RerouteWorker | null => {
    let created: RerouteWorker | null;
    try {
      created = createWorker();
    } catch (error) {
      fail(error);
      return null;
    }
    if (!created) {
      fail(undefined);
      return null;
    }
    created.addEventListener('message', (event) => receive(event.data));
    created.addEventListener('error', (event) => fail(event));
    created.addEventListener('messageerror', (event) => fail(event));
    return created;
  };

  /** Sends a job to the Worker; `whole` sends its routing and every Host geometry whatever the Worker holds. */
  const post = (job: WorkerJob, whole: boolean) => {
    if (!worker) return;
    const id = nextId++;
    const { definition, seed, reach, mode, host, climber, replay } = job.request;
    if (whole) snapshots.reset();
    const snapshot = snapshots.snapshot(host, climber);
    const known = replay && !whole ? made.get(replay.routing) : undefined;
    const message: RerouteMessage = { id, definition, seed, reach, mode, host: snapshot.snapshot, light: options.light };
    if (replay) message.replay = { routing: known ?? replay.routing, change: replay.change };
    jobs.set(id, job);
    try {
      worker.postMessage(message, snapshot.transfer);
    } catch (error) {
      jobs.delete(id);
      snapshots.reset();
      job.resolve(fallback.run(job.request, job.signal));
      fail(error);
    }
  };

  const receive = (reply: RerouteReply) => {
    const job = jobs.get(reply.id);
    if (!job) return; // aborted meanwhile
    jobs.delete(reply.id);
    if ('missing' in reply) return post(job, true);
    if ('error' in reply) return job.reject(new Error(reply.error));
    const build = fromBuildData(reply.build);
    made.set(build.routing, reply.id);
    job.resolve(build);
  };

  return {
    run(request, signal) {
      if (!broken && worker === undefined) worker = start();
      if (broken || !worker) return fallback.run(request, signal);
      return new Promise<ClimberBuild>((resolve, reject) => {
        const job: WorkerJob = { request, signal, resolve, reject };
        post(job, false);
        signal.addEventListener(
          'abort',
          () => {
            for (const [id, waiting] of jobs) if (waiting === job) jobs.delete(id);
            reject(signal.reason);
          },
          { once: true },
        );
      });
    },
    dispose() {
      worker?.terminate();
      worker = null;
      broken = true;
      jobs.clear();
      fallback.dispose?.();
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

  /** The Host Watch's look, whenever the Climber's matrices are updated (each frame its scene is drawn). */
  look(): void {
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
    this.settings.runner.dispose?.();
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
    const request: RerouteRequest = { definition, seed, reach, mode, host: this.host, climber: this.plant };
    if (change !== 'all') request.replay = { routing: this.routing, change };
    const controller = new AbortController();
    this.running = controller;
    runner.run(request, controller.signal).then(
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
