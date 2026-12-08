// Per-Strand Detail Levels of a standalone Climber (ADR 0032): opt-in (`lod` on createPlant), WebGPU
// only as a Forest's (ADR 0010). Each Strand draws Full or Light by its distance from the camera, so the
// far end of a long ivy wall thins while the near end stays full. No Impostor.
import { Matrix4, Vector3, type BufferAttribute, type Camera, type Mesh, type Object3D, type Renderer, type Scene } from 'three/webgpu';
import type { ClimberLevel, ClimberLevels, GeometryBuffers, PlantPart } from '../generator';
import { isShadowPass } from '../renderer';

/** A standalone Climber's Detail Levels (`CreatePlantOptions.lod`). */
export interface ClimberLodOptions {
  /**
   * Camera distance (world units) from which a Strand draws Light: its nearest point (of its bounds)
   * is at least this far. Default {@link DEFAULT_CLIMBER_LIGHT}.
   */
  light?: number;
  /** The camera whose distance picks every Strand's level. Default: the first non-shadow camera that draws the Climber in a frame. */
  camera?: Camera | null;
}

/** A Climber's current Detail Level settings (`plant.lod`), every default filled in. */
export interface ClimberLodSettings {
  light: number;
  /** null: the first non-shadow camera that draws the Climber in a frame. */
  camera: Camera | null;
}

/** `lod: true`: Strands draw Light from this many metres away. */
export const DEFAULT_CLIMBER_LIGHT = 10;

const PARTS: readonly PlantPart[] = ['wood', 'leaves', 'fruit', 'flowers'];
const FULL = 0;
const LIGHT = 1;

function checkLight(light: number): void {
  if (!Number.isFinite(light) || light < 0) throw new RangeError(`A Climber's lod.light must be a finite distance >= 0, got ${light}`);
}

/** The settings of `lod` with every default filled in, or null when it is missing or false. Throws a RangeError for invalid settings. */
export function resolveClimberLod(lod: boolean | ClimberLodOptions | undefined): ClimberLodSettings | null {
  if (lod === undefined || lod === false) return null;
  const options = lod === true ? {} : lod;
  const settings = { light: options.light ?? DEFAULT_CLIMBER_LIGHT, camera: options.camera ?? null };
  checkLight(settings.light);
  return settings;
}

/** One level's mesh of one part, the index buffer it draws its Strands from, and what it last drew. */
interface LevelMesh {
  mesh: Mesh;
  level: number;
  chunks: ClimberLevel['chunks'][PlantPart];
  /** The level's whole index buffer, every Strand (the mesh's own index is rewritten from it). */
  source: Uint32Array;
  /** The selection version the mesh's index was last written for. */
  version: number;
}

/**
 * The per-Strand Detail Levels of one Climber. Which backend draws it is only known on its first render
 * (as for a Forest, ADR 0010), so:
 *
 * - On WebGPURenderer's WebGL2 fallback: one console warning; `lod` is ignored and every Strand draws Full.
 * - On WebGPU: the first frame draws every Strand Full. Right after it each Full mesh gets its Light twin
 *   (a child drawn with the same material), and from then on, once per frame for the camera that picks
 *   the levels, every Strand is put at Full or Light: each level's mesh draws only its Strands' chunks of
 *   its index buffer.
 */
export class StrandDetailLevels {
  private readonly settings: ClimberLodSettings;
  private backend: 'unknown' | 'webgpu' | 'webgl' = 'unknown';
  private disposed = false;
  private readonly meshes = new Map<Mesh, LevelMesh>();
  /** Per Strand: its bounds in the Climber's space (min xyz, max xyz). */
  private readonly bounds: Float32Array;
  private readonly levels: Uint8Array;
  private version = 0;
  private frame: number | null = null;
  private camera: Camera | null = null;
  private seen: Camera | null = null;
  private readonly inverse = new Matrix4();
  private readonly position = new Vector3();

  constructor(
    settings: ClimberLodSettings,
    private readonly plant: Object3D,
    private readonly full: Record<PlantPart, Mesh>,
    private readonly climber: ClimberLevels,
    /** Makes a Light mesh from its buffers, drawn with the Full mesh's material. */
    private readonly lightMesh: (buffers: GeometryBuffers, full: Mesh) => Mesh,
  ) {
    this.settings = { ...settings };
    const { strands } = climber.full.data.skeleton;
    this.levels = new Uint8Array(strands.length);
    this.bounds = new Float32Array(strands.length * 6);
    strands.forEach((strand, s) => {
      const box = this.bounds.subarray(s * 6, s * 6 + 6);
      box.set([Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
      for (const { position } of strand.nodes) {
        for (let c = 0; c < 3; c++) {
          box[c] = Math.min(box[c]!, position[c]!);
          box[c + 3] = Math.max(box[c + 3]!, position[c]!);
        }
      }
    });
    for (const part of PARTS) this.track(full[part], FULL, climber.full.chunks[part]);
  }

  /** The settings (a copy). */
  get values(): ClimberLodSettings {
    return { ...this.settings };
  }

  /** Sets the Light distance or the camera (the other kept). Throws a RangeError for an invalid distance, keeping the old one. */
  update(value: Partial<ClimberLodSettings>): void {
    if (value.light !== undefined) checkLight(value.light);
    Object.assign(this.settings, value);
    this.frame = null; // pick again, even within this frame
  }

  /** Whether the Detail Levels are drawn: the first render was on WebGPU (not the WebGL2 fallback). */
  get active(): boolean {
    return this.backend === 'webgpu' && !this.disposed;
  }

  /** Called before any of the Climber's meshes (either level) is drawn. */
  beforeRender(renderer: Renderer, scene: Scene | null, camera: Camera | null, mesh: Mesh): void {
    if (camera && !isShadowPass(scene)) this.seen = camera;
    if (this.backend === 'unknown') this.detect(renderer);
    if (!this.active) return;
    const tracked = this.meshes.get(mesh);
    if (!tracked) return;
    this.select(renderer, scene, camera);
    if (tracked.version !== this.version) this.write(tracked);
  }

  /** Stops what is pending: nothing more is built or selected. */
  dispose(): void {
    this.disposed = true;
  }

  private detect(renderer: Renderer): void {
    const backend: object | undefined = renderer.backend;
    if (backend && 'isWebGLBackend' in backend && backend.isWebGLBackend === true) {
      this.backend = 'webgl';
      console.warn("tree.js: a Climber's Detail Levels (lod) need WebGPU; on WebGPURenderer's WebGL2 fallback it ignores lod and draws every Strand in full.");
      return;
    }
    this.backend = 'webgpu';
    // The meshes cannot join a frame whose render list is already made: the Light twins join after it.
    queueMicrotask(() => {
      if (!this.disposed) this.enable();
    });
  }

  /** Gives every Full mesh with something to draw its Light twin. */
  private enable(): void {
    const light = this.climber.light();
    for (const part of PARTS) {
      const buffers = light.data[part];
      if (buffers.indices.length === 0) continue;
      const full = this.full[part];
      const mesh = this.lightMesh(buffers, full);
      mesh.name = `${full.name} (Light)`;
      this.track(mesh, LIGHT, light.chunks[part]);
      full.add(mesh);
    }
    this.version++;
  }

  private track(mesh: Mesh, level: number, chunks: LevelMesh['chunks']): void {
    const index = mesh.geometry.getIndex();
    if (!index) return;
    this.meshes.set(mesh, { mesh, level, chunks, source: (index.array as Uint32Array).slice(), version: this.version });
  }

  /**
   * The first call of a frame picks every Strand's level for the frame's level camera: `lod.camera`
   * when set, otherwise this render's camera (for a shadow pass, the last camera seen drawing the Climber).
   */
  private select(renderer: Renderer, scene: Scene | null, camera: Camera | null): void {
    const frame = (renderer.info as { frame?: number } | undefined)?.frame ?? null;
    if (frame !== null && frame === this.frame) return;
    const levelCamera = this.settings.camera ?? (isShadowPass(scene) ? (this.camera ?? this.seen) : camera);
    if (!levelCamera) return;
    this.frame = frame;
    this.camera = levelCamera;
    levelCamera.getWorldPosition(this.position);
    this.position.applyMatrix4(this.inverse.copy(this.plant.matrixWorld).invert());
    const scale = this.plant.matrixWorld.getMaxScaleOnAxis();
    const { bounds, levels } = this;
    const p = [this.position.x, this.position.y, this.position.z];
    let changed = false;
    for (let s = 0; s < levels.length; s++) {
      let squared = 0;
      for (let c = 0; c < 3; c++) {
        const d = Math.max(bounds[s * 6 + c]! - p[c]!, 0, p[c]! - bounds[s * 6 + c + 3]!);
        squared += d * d;
      }
      const level = Math.sqrt(squared) * scale >= this.settings.light ? LIGHT : FULL;
      if (levels[s] !== level) {
        levels[s] = level;
        changed = true;
      }
    }
    if (changed) this.version++;
  }

  /** Rewrites a level mesh's index to draw only the chunks of the Strands at its level. */
  private write(tracked: LevelMesh): void {
    const index = tracked.mesh.geometry.getIndex() as BufferAttribute;
    const array = index.array as Uint32Array;
    let count = 0;
    tracked.chunks.forEach((ranges, s) => {
      if (this.levels[s] !== tracked.level) return;
      for (const { start, count: n } of ranges) {
        array.set(tracked.source.subarray(start, start + n), count);
        count += n;
      }
    });
    tracked.mesh.geometry.setDrawRange(0, count);
    index.clearUpdateRanges();
    if (count > 0) index.addUpdateRange(0, count);
    index.needsUpdate = true;
    tracked.version = this.version;
  }
}
