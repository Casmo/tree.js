// Where createForestAsync generates its Variant trees (ADR 0039): the Variant Worker, or the main thread one Variant
// per frame. Both run `generateVariantTree`, so the trees are the same either way.
import { generateVariantFull, generateVariantLight, type VariantJob, type VariantMessage, type VariantReply, type VariantTree } from './variant-work';

/** Generates Variant trees; rejects once `signal` aborts (the result is then never used). */
export interface VariantGenerator {
  generate(job: VariantJob, signal: AbortSignal): Promise<VariantTree>;
}

/** The longest {@link nextTask} waits for a frame, milliseconds: a slow GPU or a hidden tab may not draw one for long. */
const FRAME_WAIT_MS = 100;

/** Resolves on the next frame in a browser (or after {@link FRAME_WAIT_MS} without one), on the next task elsewhere (Node, tests). */
export function nextTask(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame !== 'function') return void setTimeout(resolve, 0);
    const timer = setTimeout(resolve, FRAME_WAIT_MS);
    requestAnimationFrame(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}

let mainThread: VariantGenerator | null = null;

/**
 * Generates on the main thread, one Variant per frame (its Light tree in the next) (per task outside a browser), in order: one queue for every
 * Forest, so two Forests built at once never generate two Variants in the same frame.
 */
export function mainThreadGenerator(): VariantGenerator {
  if (mainThread) return mainThread;
  let queue: Promise<unknown> = Promise.resolve();
  mainThread = {
    generate(job, signal) {
      // The Full and the Light tree each in a frame of their own.
      const run = queue.then(async (): Promise<VariantTree> => {
        await nextTask();
        signal.throwIfAborted();
        const data = generateVariantFull(job);
        if (job.light === false) return { data };
        await nextTask();
        signal.throwIfAborted();
        return { data, light: generateVariantLight(job) };
      });
      queue = run.catch(() => {});
      return run;
    },
  };
  return mainThread;
}

/** What {@link workerGenerator} needs of a Worker (a DOM `Worker`, or a stand-in in tests). */
export interface VariantWorker {
  postMessage(message: VariantMessage, transfer: Transferable[]): void;
  addEventListener(type: 'message', listener: (event: { data: VariantReply }) => void): void;
  addEventListener(type: 'error' | 'messageerror', listener: (event: unknown) => void): void;
  terminate(): void;
}

/** The Variant Worker of the library (null where there are no Workers, as in Node). */
function variantWorker(): VariantWorker | null {
  if (typeof Worker === 'undefined') return null;
  // Written out so bundlers (Vite, webpack, Rollup plugins) find and bundle the Worker module.
  return new Worker(new URL('./variant.worker.ts', import.meta.url), { type: 'module', name: 'tree.js Forest Variants' }) as unknown as VariantWorker;
}

/** How long an idle Variant Worker is kept for the next Forest, milliseconds. */
export const WORKER_IDLE_MS = 10_000;

export interface WorkerGeneratorOptions {
  /** Makes the Worker (default: the library's own); null or a throw = no Worker. */
  createWorker?: () => VariantWorker | null;
  /** Where Variants are generated without a Worker (default {@link mainThreadGenerator}). */
  fallback?: VariantGenerator;
  /** How long the Worker is kept once idle (default {@link WORKER_IDLE_MS}). */
  idleMs?: number;
}

interface WorkerJob {
  job: VariantJob;
  signal: AbortSignal;
  resolve: (tree: VariantTree | Promise<VariantTree>) => void;
  reject: (reason: unknown) => void;
}

/**
 * Generates Variant trees in a Web Worker, made on the first job and ended once idle for `idleMs`. Where there are
 * no Workers (Node, tests), the Worker cannot be made, or it fails to load (a bundler that cannot bundle it), jobs
 * fall back on `fallback`, with one console warning for a Worker that failed. Results equal the main thread's.
 */
export function workerGenerator(options: WorkerGeneratorOptions = {}): VariantGenerator {
  const fallback = options.fallback ?? mainThreadGenerator();
  const createWorker = options.createWorker ?? variantWorker;
  const idleMs = options.idleMs ?? WORKER_IDLE_MS;
  const jobs = new Map<number, WorkerJob>();
  let worker: VariantWorker | null = null;
  let broken = false;
  let idle: ReturnType<typeof setTimeout> | null = null;
  let nextId = 1;

  /** Gives up on the Worker: every job waiting for it, and every later one, runs on `fallback`. */
  const fail = (reason: unknown) => {
    if (broken) return;
    broken = true;
    if (reason !== undefined) console.warn('tree.js: the Forest Variant Worker could not run, so Variants are generated on the main thread', reason);
    worker?.terminate();
    worker = null;
    const waiting = [...jobs.values()];
    jobs.clear();
    for (const job of waiting) job.resolve(fallback.generate(job.job, job.signal));
  };

  const start = (): VariantWorker | null => {
    let created: VariantWorker | null;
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

  /** Ends the Worker once no job has waited for `idleMs`. */
  const settle = () => {
    if (jobs.size > 0 || !worker) return;
    idle = setTimeout(() => {
      idle = null;
      if (jobs.size > 0) return;
      worker?.terminate();
      worker = null;
    }, idleMs);
  };

  const receive = (reply: VariantReply) => {
    const job = jobs.get(reply.id);
    if (job) {
      jobs.delete(reply.id);
      if ('error' in reply) job.reject(new Error(reply.error));
      else job.resolve(reply.tree);
    }
    settle();
  };

  return {
    generate(job, signal) {
      if (signal.aborted) return Promise.reject(signal.reason);
      if (idle !== null) {
        clearTimeout(idle);
        idle = null;
      }
      if (!broken && !worker) worker = start();
      if (broken || !worker) return fallback.generate(job, signal);
      const running = worker;
      return new Promise<VariantTree>((resolve, reject) => {
        const id = nextId++;
        const entry: WorkerJob = { job, signal, resolve, reject };
        jobs.set(id, entry);
        signal.addEventListener(
          'abort',
          () => {
            if (jobs.get(id) !== entry) return;
            jobs.delete(id);
            reject(signal.reason);
            settle();
          },
          { once: true },
        );
        try {
          running.postMessage({ id, job }, []);
        } catch (error) {
          fail(error);
        }
      });
    },
  };
}

let shared: VariantGenerator | null = null;

/** The library's Variant Worker, shared by every createForestAsync. */
export function sharedWorkerGenerator(): VariantGenerator {
  return (shared ??= workerGenerator());
}
