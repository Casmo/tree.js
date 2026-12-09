import type { ClimberDefinition } from '../definition';
import { dressClimber, climberRules, strandTime } from './climber';
import { meshClimberLevels } from './index';
import type { ClimberLevels } from './climber-levels';
import type { GrowContext } from './habit';
import { routeSteps, type Replay, type Routing } from './strands';

/**
 * Everything one Climber route needs (ADR 0029, ADR 0030): the first route at createPlant, or a Re-route that
 * replays a previous routing on a changed Host. Plain data plus the Host queries in `context`, so the same
 * job runs time-sliced on the main thread or (with the Host queries rebuilt there) in a Worker.
 */
export interface ClimberJob {
  definition: ClimberDefinition;
  seed: number;
  /** The Host as routing reads it, in the Climber's space, and the runtime options (Reach limit, Climber Mode). */
  context: GrowContext;
  /** Replay this routing per Strand on the changed Host; absent = route afresh. */
  replay?: Replay;
}

/** What a {@link ClimberJob} gives. */
export interface ClimberBuild {
  /** The routing (before Sculpts): what the next Re-route replays. */
  routing: Routing;
  /** The Climber's Plant data and Strand chunks (`levels.full`, equal to `generatePlant`), and its Light level on demand. */
  levels: ClimberLevels;
  /**
   * Strand id → the Growth at which the Strand was cut and grew anew (its parts from there on are new), for
   * every Strand that is not kept whole; a Strand grown afresh is cut at its first node. Empty when nothing changed.
   */
  replayed: Record<string, number>;
}

/**
 * A {@link ClimberJob} run in steps: it yields after every Strand it routes and once more before meshing, so a
 * caller can spread it over frames (about 1-2 ms each), and returns the build. The result depends only on
 * the job: a replay equals a fresh route on the same Host (ADR 0030's guarantee).
 */
export function* climberSteps(job: ClimberJob): Generator<void, ClimberBuild> {
  const { definition, seed, context } = job;
  const rules = climberRules(definition, seed, context);
  const { routing, cuts } = yield* routeSteps(rules, seed, context.host, job.replay);
  const replayed: Record<string, number> = {};
  for (const strand of routing.strands) {
    const cut = cuts[strand.id];
    if (cut !== undefined) replayed[strand.id] = strandTime(rules, strand.level, cut);
  }
  yield;
  const built = dressClimber(definition, seed, routing, rules, context);
  return { routing, levels: meshClimberLevels(definition, seed, built), replayed };
}

/** {@link climberSteps} at once (the first route at createPlant is synchronous). */
export function buildClimber(job: ClimberJob): ClimberBuild {
  const steps = climberSteps(job);
  for (;;) {
    const next = steps.next();
    if (next.done) return next.value;
  }
}
