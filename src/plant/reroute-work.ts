// What the Re-route Worker does (ADR 0030), apart from the Worker itself so tests can run it in-process:
// rebuild the Host queries from a snapshot, run the same ClimberJob as the main thread, send the build back.
import type { ClimberDefinition } from '../definition';
import { buildClimber, type ClimberBuild, type ClimberMode, type HostChange, type Routing } from '../generator';
import type { ClimberLevel } from '../generator/climber-levels';
import { MissingGeometry, ReceivedHost } from '../host/received';
import type { HostSnapshot } from '../host/snapshot';

/** A Re-route for the Worker. */
export interface RerouteMessage {
  /** Numbers the jobs of one Worker, in order. */
  id: number;
  definition: ClimberDefinition;
  seed: number;
  reach?: number;
  mode?: ClimberMode;
  host: HostSnapshot;
  /**
   * The routing to replay and where the Host changed; the routing is the id of the job that built it when
   * the Worker made it (it keeps the last few), so it need not be sent back.
   */
  replay?: { routing: Routing | number; change: HostChange };
  /** Whether the build needs its Light level (the Climber has Detail Levels): it is then made in the Worker too. */
  light: boolean;
}

/** A {@link ClimberBuild} as plain data: the Light level made already (when asked for). */
export interface BuildData {
  routing: Routing;
  full: ClimberLevel;
  light?: ClimberLevel;
  replayed: Record<string, number>;
}

/**
 * The Worker's answer to a {@link RerouteMessage}: the build, an error, or `missing` when it lacks the routing
 * or a Host geometry the message counts on (then send it again with the routing and every geometry).
 */
export type RerouteReply = { id: number; build: BuildData } | { id: number; error: string } | { id: number; missing: true };

/** How many routings the Worker keeps for replays by id. */
const KEPT_ROUTINGS = 4;

/** The Worker's state: the Host geometries it holds and the routings it made last. */
export class RerouteWorkspace {
  private host = new ReceivedHost();
  private routings = new Map<number, Routing>();

  /** Runs one message: the reply and the buffers to transfer with it. */
  handle(message: RerouteMessage): { reply: RerouteReply; transfer: ArrayBuffer[] } {
    const { id, definition, seed, reach, mode, replay } = message;
    try {
      // The Host first, so the geometries it brings are held whatever else happens.
      const context = { ...this.host.context(message.host), reach, mode };
      let routing: Routing | undefined;
      if (replay) {
        routing = typeof replay.routing === 'number' ? this.routings.get(replay.routing) : replay.routing;
        if (!routing) return { reply: { id, missing: true }, transfer: [] };
      }
      const build = buildClimber({ definition, seed, context, ...(replay && { replay: { routing: routing!, change: replay.change } }) });
      this.routings.set(id, build.routing);
      for (const kept of this.routings.keys()) if (this.routings.size > KEPT_ROUTINGS) this.routings.delete(kept);
      const data = buildData(build, message.light);
      return { reply: { id, build: data }, transfer: levelBuffers(data) };
    } catch (error) {
      if (error instanceof MissingGeometry) return { reply: { id, missing: true }, transfer: [] };
      return { reply: { id, error: error instanceof Error ? (error.stack ?? error.message) : String(error) }, transfer: [] };
    }
  }
}

/** A build as plain data (the Light level made now when asked for). */
export function buildData(build: ClimberBuild, light: boolean): BuildData {
  const data: BuildData = { routing: build.routing, full: build.levels.full, replayed: build.replayed };
  if (light) data.light = build.levels.light();
  return data;
}

/** The build again from its plain data. */
export function fromBuildData(data: BuildData): ClimberBuild {
  const { light } = data;
  return {
    routing: data.routing,
    levels: {
      full: data.full,
      light: () => {
        if (!light) throw new Error('tree.js: this Re-route was built without its Light level');
        return light;
      },
    },
    replayed: data.replayed,
  };
}

/** The mesh buffers of a build, to transfer rather than copy. */
function levelBuffers(data: BuildData): ArrayBuffer[] {
  const buffers = new Set<ArrayBuffer>();
  for (const level of [data.full, data.light]) {
    if (!level) continue;
    for (const part of ['wood', 'leaves', 'fruit', 'flowers'] as const) {
      const geometry = level.data[part];
      for (const array of [geometry.positions, geometry.normals, geometry.uvs, geometry.colors, geometry.indices, ...Object.values(geometry.attributes).map((a) => a.array)]) {
        if (ArrayBuffer.isView(array)) buffers.add(array.buffer as ArrayBuffer);
      }
    }
  }
  return [...buffers];
}
