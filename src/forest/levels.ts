// Forest Detail Levels on the GPU (ADR 0010): per Variant, a compute pass sorts the trees into one
// list per Detail Level and fills the indirect draw arguments of the meshes that draw each level.
import {
  BufferGeometry,
  Frustum,
  IndirectStorageBufferAttribute,
  Matrix4,
  Mesh,
  StorageBufferAttribute,
  Vector3,
  type Vector4,
  type Camera,
  type ComputeNode,
  type Material,
  type Node,
  type Object3D,
  type Renderer,
  type Scene,
  type StorageBufferNode,
  type UniformArrayNode,
  type UniformNode,
} from 'three/webgpu';
import { atomicAdd, atomicLoad, atomicStore, bool, float, Fn, If, instanceIndex, max, screenCoordinate, select, storage, uint, uniform, varying, vec3, vec4 } from 'three/tsl';
import { isShadowPass } from '../renderer';
import { DetailLevel, DITHER_SIZE, MIN_LOD_SCALE } from './lod';
import { drawsDetailLevel, INSTANCE_STRIDE, rotateByQuaternion, type LevelInstance } from './nodes';

/** Detail Levels a Variant can draw: Full, Light and Impostor. Lists and draw arguments have room for all three. */
export const LEVEL_COUNT = 3;
/** Meshes (materials) one Detail Level draws at most: wood, leaves, Fruit and Flowers, and those of a Dressed Variant's Climber. */
export const MAX_LEVEL_PARTS = 8;
/** u32s per indexed indirect draw: indexCount, instanceCount, firstIndex, baseVertex, firstInstance. */
const ARGS_STRIDE = 5;
/** vec4s per tree in the GPU tree data: rotation, state (as the instance data), position. */
const TREE_VEC4S = 3;
/**
 * `storage()` with the element count, which three r187 needs. r188 takes the count from the buffer and dropped the
 * parameter (a third argument is ignored), so this keeps one call that type-checks with both.
 */
const storageBuffer: <const T extends 'vec4' | 'uint' | 'float'>(value: StorageBufferAttribute, type: T, count: number) => StorageBufferNode<T> = storage;

/** The live values every Variant's level selection reads (one set per Forest). */
export interface DetailLevelUniforms {
  light: UniformNode<'float', number>;
  impostor: UniformNode<'float', number>;
  fade: UniformNode<'float', number>;
  /** World position of the camera that picks the levels this frame. */
  camera: UniformNode<'vec3', Vector3>;
  /** The Forest's world matrix (tree positions are in forest space). */
  forest: UniformNode<'mat4', Matrix4>;
  /**
   * The farthest Detail Level that can be drawn: Light until the Impostors are baked. Trees
   * beyond it draw at it, without a cross-fade into the level that is not there.
   */
  farthest: UniformNode<'uint', number>;
  /** 1: trees outside the level camera's view are left out (`lod.cull`, ADR 0041); 0: every tree is drawn. */
  cull: UniformNode<'uint', number>;
  /** How far outside the view a tree may lie and still be drawn, world units. */
  cullMargin: UniformNode<'float', number>;
  /** The level camera's six view planes in world space: inward unit normal, constant. Only written while culling. */
  planes: UniformArrayNode<'vec4'>;
}

/** A sphere around a Variant's fully grown tree with its Wind sway, tree space. */
export interface TreeBounds {
  center: readonly [number, number, number];
  radius: number;
}

/** One mesh of a Detail Level: the geometry (shared vertex data) and the material it draws with. */
export interface LevelPart {
  name: string;
  geometry: BufferGeometry;
  material: Material;
}

/** The meshes of one Detail Level of a Variant. */
export interface LevelMeshes {
  level: DetailLevel;
  meshes: Mesh[];
}

/** The 8 × 8 Bayer threshold of this fragment (twin of `ditherThreshold`). */
function ditherThresholdNode(): Node<'float'> {
  const x = uint(screenCoordinate.x).bitAnd(7);
  const y = uint(screenCoordinate.y).bitAnd(7);
  const v = x.bitXor(y);
  const rank = v
    .bitAnd(1)
    .shiftLeft(5)
    .bitOr(y.bitAnd(1).shiftLeft(4))
    .bitOr(v.bitAnd(2).shiftLeft(2))
    .bitOr(y.bitAnd(2).shiftLeft(1))
    .bitOr(v.bitAnd(4).shiftRight(1))
    .bitOr(y.bitAnd(4).shiftRight(2));
  return float(rank).add(0.5).div(DITHER_SIZE * DITHER_SIZE);
}

/** 0 below `start`, 1 from `end`, linear in between (twin of `ramp` in lod.ts). */
function ramp(x: Node<'float'>, start: Node<'float'>, end: Node<'float'>): Node<'float'> {
  const step = select(x.greaterThanEqual(end), float(1), float(0));
  return select(end.lessThanEqual(start), step, x.sub(start).div(end.sub(start)).clamp(0, 1));
}

/**
 * The GPU side of one Variant's Detail Levels: the tree data by slot, one list of tree slots per
 * level (with each entry's cross-fade), the indirect draw arguments, the compute pass that fills
 * them, and the meshes of every level (they draw indirectly and read their trees by slot).
 *
 * - `setLevel(level, parts)` gives a level its meshes (Full and Light now; an Impostor card later).
 * - `write(slot, …)` / `count` mirror the Variant's instance data; `resize(capacity)` keeps them.
 * - `dispatches` run once per frame for the camera that picks the levels, before any of the meshes is drawn.
 */
export class VariantLevels {
  /** Every level's meshes, nearest level first. */
  readonly levels: LevelMeshes[] = [];
  private capacityValue: number;
  private treeData: StorageBufferAttribute;
  private lists: StorageBufferAttribute;
  private dithers: StorageBufferAttribute;
  private readonly counters = new StorageBufferAttribute(new Uint32Array(LEVEL_COUNT), 1);
  private readonly args = new IndirectStorageBufferAttribute(new Uint32Array(LEVEL_COUNT * MAX_LEVEL_PARTS * ARGS_STRIDE), 1);
  // The draw side reads the buffers through these nodes; resize() points them at the new buffers.
  private readonly treeNode: StorageBufferNode<'vec4'>;
  private readonly listNode: StorageBufferNode<'uint'>;
  private readonly ditherNode: StorageBufferNode<'float'>;
  private readonly countNode = uniform(0, 'uint');
  /** The farthest level this Variant's trees may draw at (below the Forest's `farthest`), see `cap`. */
  private readonly capNode = uniform(DetailLevel.Impostor, 'uint');
  private readonly levelOf = new WeakMap<object, DetailLevel>();
  private computeNodes: ComputeNode[];
  /** Bumped whenever the trees change (data, count, capacity): the levels must be selected again. */
  version = 0;
  /** What the meshes read per tree (see `drawsDetailLevel`). */
  private readonly instance: LevelInstance;

  constructor(
    capacity: number,
    private readonly uniforms: DetailLevelUniforms,
    private readonly setupMesh: (mesh: Mesh) => void,
    /** Around one tree of the Variant (what culling tests). */
    private readonly bounds: TreeBounds = { center: [0, 0, 0], radius: Infinity },
  ) {
    this.capacityValue = capacity;
    this.treeData = new StorageBufferAttribute(new Float32Array(capacity * TREE_VEC4S * 4), 4);
    this.lists = new StorageBufferAttribute(new Uint32Array(LEVEL_COUNT * capacity), 1);
    this.dithers = new StorageBufferAttribute(new Float32Array(LEVEL_COUNT * capacity), 1);
    this.treeNode = storageBuffer(this.treeData, 'vec4', capacity * TREE_VEC4S).toReadOnly();
    this.listNode = storageBuffer(this.lists, 'uint', LEVEL_COUNT * capacity).toReadOnly();
    this.ditherNode = storageBuffer(this.dithers, 'float', LEVEL_COUNT * capacity).toReadOnly();

    // The entry of the level list this instance draws: the level's base (per mesh) + instanceIndex.
    // A flat varying, so the fragment stage reads the same entry.
    const base = uniform(0, 'uint').onObjectUpdate(({ object }) => (this.levelOf.get(object as object) ?? 0) * this.capacityValue);
    const entry = varying(base.add(instanceIndex)) as unknown as Node<'uint'>;
    const slot = this.listNode.element(entry) as unknown as Node<'uint'>;
    const tree = (k: number) => this.treeNode.element(slot.mul(TREE_VEC4S).add(k)) as unknown as Node<'vec4'>;
    // dither >= 0: the nearer level of a cross-fade, drawn where threshold < dither; < 0: the next
    // level, drawn where threshold >= -dither (see `showsPixel`).
    const dither = this.ditherNode.element(entry) as unknown as Node<'float'>;
    const threshold = ditherThresholdNode();
    this.instance = {
      slot,
      rotation: tree(0),
      state: tree(1),
      position: tree(2).xyz,
      visible: select(dither.greaterThanEqual(0), threshold.lessThan(dither), threshold.greaterThanEqual(dither.negate())) as unknown as Node<'bool'>,
    };
    this.computeNodes = this.createDispatches();
  }

  get capacity(): number {
    return this.capacityValue;
  }

  /** Number of trees (slots 0..count-1 are in use). */
  get count(): number {
    return this.countNode.value;
  }

  set count(value: number) {
    this.countNode.value = value;
    this.version++;
  }

  /**
   * The farthest Detail Level this Variant's trees draw at, on top of the Forest's `farthest`: a Dressed
   * Variant draws Light instead of an Impostor while the Forest's Climber Growth animates (ADR 0032).
   */
  get cap(): DetailLevel {
    return this.capNode.value as DetailLevel;
  }

  set cap(level: DetailLevel) {
    if (this.capNode.value === level) return;
    this.capNode.value = level;
    this.version++;
  }

  /** The compute dispatches to run once per frame (reset, select, draw arguments). */
  get dispatches(): readonly ComputeNode[] {
    return this.computeNodes;
  }

  /** Every mesh of every level. */
  get meshes(): Mesh[] {
    return this.levels.flatMap((l) => l.meshes);
  }

  /**
   * The GPU buffers in use: the tree data by slot (`TREE_VEC4S` vec4 per slot), the level lists and
   * their cross-fades (`LEVEL_COUNT` × capacity), the level counters and the draw arguments. The first
   * three are replaced when the Variant grows; the counters and the draw arguments are kept.
   */
  get buffers(): {
    trees: StorageBufferAttribute;
    lists: StorageBufferAttribute;
    dithers: StorageBufferAttribute;
    counters: StorageBufferAttribute;
    args: IndirectStorageBufferAttribute;
  } {
    return { trees: this.treeData, lists: this.lists, dithers: this.dithers, counters: this.counters, args: this.args };
  }

  /** The indirect draw arguments, LEVEL_COUNT × MAX_LEVEL_PARTS draws of 5 u32 (for read-back). */
  get drawArguments(): IndirectStorageBufferAttribute {
    return this.args;
  }

  /**
   * How many trees each Detail Level drew in the last selection (indexed by DetailLevel; a tree in a
   * cross-fade counts at both levels), read back from the draw arguments on the GPU.
   */
  async drawnCounts(renderer: Renderer): Promise<number[]> {
    const args = new Uint32Array(await renderer.getArrayBufferAsync(this.args));
    return Array.from({ length: LEVEL_COUNT }, (_, level) => args[level * MAX_LEVEL_PARTS * ARGS_STRIDE + 1]!);
  }

  /**
   * Gives `level` its meshes (at most MAX_LEVEL_PARTS parts), one per part, each drawn
   * indirectly from the level's list. A part without indices (e.g. the leaves of a bare
   * Definition) gets no mesh: WebGPU would draw it with an index count of 0. Returns the meshes;
   * the caller adds them to the scene.
   */
  setLevel(level: DetailLevel, parts: readonly LevelPart[]): Mesh[] {
    if (parts.length > MAX_LEVEL_PARTS) throw new RangeError(`A Detail Level has at most ${MAX_LEVEL_PARTS} meshes`);
    if (this.levels.some((l) => l.level === level)) throw new Error(`Detail Level ${level} already has its meshes`);
    const array = this.args.array as Uint32Array;
    const drawn = parts.filter((part) => (part.geometry.getIndex()?.count ?? 0) > 0);
    const meshes = drawn.map((part, i) => {
      const draw = (level * MAX_LEVEL_PARTS + i) * ARGS_STRIDE;
      const geometry = new BufferGeometry();
      for (const [name, attribute] of Object.entries(part.geometry.attributes)) geometry.setAttribute(name, attribute);
      geometry.setIndex(part.geometry.getIndex());
      array[draw] = geometry.getIndex()!.count;
      geometry.setIndirect(this.args, draw * 4);
      const mesh = new Mesh(geometry, part.material);
      mesh.name = part.name;
      // The level lists span the whole forest: the compute pass decides what is drawn, not the CPU.
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      // Raycasting stays on the Variant's instanced meshes (one hit per tree, `instanceId` = slot).
      mesh.raycast = () => {};
      this.levelOf.set(mesh, level);
      drawsDetailLevel(mesh, this.instance);
      this.setupMesh(mesh);
      return mesh;
    });
    this.args.needsUpdate = true; // only before the first frame: later uploads would wipe the GPU's counts
    this.levels.push({ level, meshes });
    this.levels.sort((a, b) => a.level - b.level);
    return meshes;
  }

  /**
   * Writes one tree: `instance` = its INSTANCE_STRIDE floats of instance data (rotation, state),
   * `position` = its base in forest space.
   */
  write(slot: number, instance: ArrayLike<number>, position: readonly [number, number, number]): void {
    const array = this.treeData.array as Float32Array;
    const o = slot * TREE_VEC4S * 4;
    for (let i = 0; i < INSTANCE_STRIDE; i++) array[o + i] = instance[i]!;
    array[o + 8] = position[0];
    array[o + 9] = position[1];
    array[o + 10] = position[2];
    array[o + 11] = 0;
    this.treeData.needsUpdate = true;
    this.version++;
  }

  /** Room for `capacity` trees (the tree data is kept; the lists are refilled every frame). */
  resize(capacity: number): void {
    const treeData = new StorageBufferAttribute(new Float32Array(capacity * TREE_VEC4S * 4), 4);
    (treeData.array as Float32Array).set((this.treeData.array as Float32Array).subarray(0, Math.min(capacity, this.capacityValue) * TREE_VEC4S * 4));
    this.disposeBuffers();
    this.capacityValue = capacity;
    this.treeData = treeData;
    this.lists = new StorageBufferAttribute(new Uint32Array(LEVEL_COUNT * capacity), 1);
    this.dithers = new StorageBufferAttribute(new Float32Array(LEVEL_COUNT * capacity), 1);
    for (const [node, attribute, count] of [
      [this.treeNode, this.treeData, capacity * TREE_VEC4S],
      [this.listNode, this.lists, LEVEL_COUNT * capacity],
      [this.ditherNode, this.dithers, LEVEL_COUNT * capacity],
    ] as const) {
      node.value = attribute;
      node.bufferCount = count;
    }
    for (const node of this.computeNodes) node.dispose();
    this.computeNodes = this.createDispatches();
    this.version++;
  }

  /** Frees the meshes' geometry, the buffers and the compute pass (the materials belong to the Variant). */
  dispose(): void {
    for (const mesh of this.meshes) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    this.levels.length = 0;
    this.disposeBuffers();
    this.counters.dispose();
    this.args.dispose();
    for (const node of this.computeNodes) node.dispose();
  }

  private disposeBuffers(): void {
    this.treeData.dispose();
    this.lists.dispose();
    this.dithers.dispose();
  }

  /**
   * The compute pass: reset the level counters; sort every tree into its level list (and, in a
   * cross-fade, the next level's too), mirroring `selectDetailLevel`; copy the counts into the draw
   * arguments of every level's meshes.
   */
  private createDispatches(): ComputeNode[] {
    const capacity = this.capacityValue;
    const { light, impostor, fade, camera, forest, farthest, cull, cullMargin, planes } = this.uniforms;
    const { center, radius } = this.bounds;
    const counters = storageBuffer(this.counters, 'uint', LEVEL_COUNT).toAtomic();
    const trees = storageBuffer(this.treeData, 'vec4', capacity * TREE_VEC4S).toReadOnly();
    const lists = storageBuffer(this.lists, 'uint', LEVEL_COUNT * capacity);
    const dithers = storageBuffer(this.dithers, 'float', LEVEL_COUNT * capacity);
    const args = storageBuffer(this.args, 'uint', LEVEL_COUNT * MAX_LEVEL_PARTS * ARGS_STRIDE);
    const count = this.countNode;

    const reset = Fn(() => {
      If(instanceIndex.lessThan(LEVEL_COUNT), () => {
        atomicStore(counters.element(instanceIndex), uint(0));
      });
    })().compute(LEVEL_COUNT);

    const append = (level: Node<'uint'>, i: Node<'uint'>, dither: Node<'float'>) => {
      const at = atomicAdd(counters.element(level), uint(1)).toVar();
      const entry = level.mul(uint(capacity)).add(at);
      lists.element(entry).assign(i);
      dithers.element(entry).assign(dither);
    };

    /** Whether tree `i` is drawn: always without culling, else when its bounding sphere is in view (`inView`). */
    const shown = (i: Node<'uint'>): Node<'bool'> => {
      if (!Number.isFinite(radius)) return bool(true);
      const visible = bool(true).toVar();
      If(cull.equal(uint(1)), () => {
        const rotation = trees.element(i.mul(TREE_VEC4S));
        const scale = trees.element(i.mul(TREE_VEC4S).add(1)).x;
        const base = trees.element(i.mul(TREE_VEC4S).add(2)).xyz;
        const middle = forest.mul(vec4(base.add(rotateByQuaternion(rotation, vec3(...center)).mul(scale)), 1)).xyz;
        const stretch = max(max(forest.mul(vec4(1, 0, 0, 0)).xyz.length(), forest.mul(vec4(0, 1, 0, 0)).xyz.length()), forest.mul(vec4(0, 0, 1, 0)).xyz.length());
        const reach = scale.mul(radius).mul(stretch).add(cullMargin);
        for (let p = 0; p < 6; p++) {
          const plane = planes.element(p) as unknown as Node<'vec4'>;
          visible.assign(visible.and(plane.xyz.dot(middle).add(plane.w).greaterThanEqual(reach.negate())));
        }
      });
      return visible;
    };

    const select_ = Fn(() => {
      const i = instanceIndex;
      If(i.lessThan(count).and(shown(i)), () => {
        const state = trees.element(i.mul(TREE_VEC4S).add(1));
        const base = trees.element(i.mul(TREE_VEC4S).add(2)).xyz;
        const world = forest.mul(vec4(base, 1)).xyz;
        // selectDetailLevel, line by line.
        const t = world.distance(camera).div(state.x.max(MIN_LOD_SCALE));
        const half = fade.mul(0.5);
        const toImpostor = select(
          state.y.greaterThanEqual(1),
          ramp(t, impostor.mul(float(1).sub(half)), impostor.mul(float(1).add(half))),
          float(0),
        );
        const toLight = ramp(t, light.mul(float(1).sub(half)), light.mul(float(1).add(half)));
        const level = uint(DetailLevel.Full).toVar();
        const amount = toLight.toVar();
        If(toImpostor.greaterThanEqual(1), () => {
          level.assign(DetailLevel.Impostor);
          amount.assign(0);
        })
          .ElseIf(toImpostor.greaterThan(0), () => {
            level.assign(DetailLevel.Light);
            amount.assign(toImpostor);
          })
          .ElseIf(toLight.greaterThanEqual(1), () => {
            level.assign(DetailLevel.Light);
            amount.assign(0);
          });
        // Nothing beyond the farthest level that can be drawn (no Impostors yet: Light, not faded).
        const limit = select(farthest.lessThan(this.capNode), farthest, this.capNode);
        If(level.greaterThanEqual(limit), () => {
          level.assign(limit);
          amount.assign(0);
        });
        const nearer = float(1).sub(amount);
        append(level, i, nearer);
        If(amount.greaterThan(0), () => {
          append(level.add(uint(1)), i, nearer.negate());
        });
      });
    })().compute(capacity);

    const draws = LEVEL_COUNT * MAX_LEVEL_PARTS;
    const copyCounts = Fn(() => {
      If(instanceIndex.lessThan(draws), () => {
        const level = instanceIndex.div(uint(MAX_LEVEL_PARTS));
        args.element(instanceIndex.mul(ARGS_STRIDE).add(1)).assign(atomicLoad(counters.element(level)));
      });
    })().compute(draws);

    return [reset, select_, copyCounts];
  }
}

/**
 * Picks the level camera (the camera whose distance picks every tree's Detail Level) and runs every
 * Variant's level selection before a Detail Level mesh of the Forest is drawn: once per frame (`renderer.info.frame`), and again in the same frame only when
 * something it depends on changed (trees, settings, the level camera's or the Forest's position). So
 * every render of a frame (shadow passes, other cameras) draws the levels of the frame's level camera.
 */
export class LevelSelection {
  private frame: number | null = null;
  /** The level camera of the current frame. */
  private camera: Camera | null = null;
  /** The last non-shadow camera seen drawing the Forest (before the first selection). */
  private seen: Camera | null = null;
  /** What the last selection was made from (see `inputs`). */
  private last: number[] = [];
  private readonly position = new Vector3();
  private readonly frustum = new Frustum();
  private readonly viewProjection = new Matrix4();

  constructor(private readonly uniforms: DetailLevelUniforms) {}

  /** Notes the camera of a render that draws the Forest, unless it is a shadow pass. */
  observe(scene: Scene | null, camera: Camera | null): void {
    if (camera && !isShadowPass(scene)) this.seen = camera;
  }

  /**
   * Called before a Detail Level mesh is drawn. The first call of a frame fixes the frame's level
   * camera: `explicit` (`lod.camera`) when set, otherwise the camera of this render. A shadow map can
   * be drawn before the camera's own render reaches the Forest: then it is the previous frame's level
   * camera (or, on the first frame, the last camera seen drawing the Forest).
   */
  prepare(renderer: Renderer, scene: Scene | null, camera: Camera | null, explicit: Camera | null, forest: Object3D, variants: readonly VariantLevels[]): void {
    this.observe(scene, camera);
    if (typeof renderer.compute !== 'function') return;
    const frame = (renderer.info as { frame?: number } | undefined)?.frame ?? null;
    if (frame === null || frame !== this.frame) {
      const lodCamera = explicit ?? (isShadowPass(scene) ? (this.camera ?? this.seen ?? camera) : camera);
      if (!lodCamera) return;
      this.frame = frame;
      this.camera = lodCamera;
      this.last = [];
    } else if (explicit) {
      this.camera = explicit;
    }
    const inputs = this.inputs(this.camera!, forest, variants);
    if (inputs.length === this.last.length && inputs.every((v, i) => v === this.last[i])) return;
    this.last = inputs;
    this.uniforms.camera.value.copy(this.position);
    this.uniforms.forest.value.copy(forest.matrixWorld);
    void renderer.compute(variants.flatMap((v) => v.dispatches));
  }

  /** Writes the camera's view planes to the uniforms and returns their numbers. */
  private view(camera: Camera): number[] {
    this.viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.viewProjection, camera.coordinateSystem, camera.reversedDepth);
    const planes = this.uniforms.planes.array as Vector4[];
    this.frustum.planes.forEach(({ normal, constant }, i) => planes[i]!.set(normal.x, normal.y, normal.z, constant));
    return planes.flatMap((plane) => plane.toArray());
  }

  /** Everything the selection reads (leaves the camera's world position in `this.position`). */
  private inputs(camera: Camera, forest: Object3D, variants: readonly VariantLevels[]): number[] {
    camera.updateMatrixWorld();
    camera.getWorldPosition(this.position);
    const { light, impostor, fade, farthest, cull, cullMargin } = this.uniforms;
    return [
      cull.value,
      ...(cull.value ? [cullMargin.value, ...this.view(camera)] : []),
      ...this.position.toArray(),
      ...forest.matrixWorld.elements,
      light.value,
      impostor.value,
      fade.value,
      farthest.value,
      ...variants.map((v) => v.version),
    ];
  }
}
