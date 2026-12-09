import {
  BufferAttribute,
  BufferGeometry,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  Mesh,
  type Material,
  MeshStandardNodeMaterial,
  type Node,
  type NodeMaterial,
  type UniformNode,
  Matrix4,
  Vector3,
  type Object3D,
  type Object3DEventMap,
} from 'three/webgpu';
import { modelWorldMatrix, select, uniform, vec4 } from 'three/tsl';
import {
  MAX_INNER_GLOW,
  parseDefinition,
  type InnerGlowDefinition,
  type LeafPalette,
  type MaterialFeatures,
  type TranslucencyDefinition,
  type PlantDefinition,
  type PlantDefinitionInput,
} from '../definition';
import { generatePlant, type ClimberBuild, type ClimberLevel, type ClimberLevels, type GeometryBuffers, type PlantData, type SkeletonOf } from '../generator';
import { clampGrowth, growthOptionsOf, growthPosition, rideGrowthPosition, type RerouteUniforms } from '../growth';
import { createBarkMaterial, createFlowerMaterial, createFruitMaterial, createLeafMaterial } from '../materials';
import { applyInnerGlow, innerGlowOf, innerGlowUniforms, type InnerGlowUniforms } from '../materials/enchanted';
import { LiveMaterialFeatures } from '../materials/material-features';
import { youngLeafColor } from '../materials/young-leaves';
import { LiveShaderHooks, partHookTarget, ShaderHookedGroup, type PlantShaderHooks } from '../materials/shader-hooks';
import { assertWebGPURenderer, webgpuRenderer } from '../renderer';
import type { Camera, Renderer, Scene } from 'three/webgpu';
import { applySeasonToLeafMaterial, createFlowerSeasonNodes, createFruitSeasonNodes, createSeasonNodes, definitionForSeed, pickLeafPalette, type SeasonUniform } from '../season';
import { checkedSeason } from '../season/check';
import { textureReady, type TextureOptions } from '../textures';
import { seedRandom } from '../random';
import { applyWind, rideWindOffset, sceneWind, windOffset, Wind, WindBinding, WindResponse, type RideFrame } from '../wind';
import { setWindMotion } from '../wind/motion';
import { StrandDetailLevels, type ClimberLodSettings } from './strand-levels';
import { TRANSITION_PARTS, transitionBuffers } from './transition';
import type { Host } from '../host';
import type { PlantPart } from '../generator';

/**
 * The Generator's per-vertex part attributes (`aLevel`, `aSeason`, `aWind`, ...) go into one
 * interleaved vertex buffer: WebGPU allows only 8 vertex buffers per draw by default, and a
 * textured leaf already reads position, normal, uv and colour besides Growth, Season and Wind.
 */
function setPartAttributes(geometry: BufferGeometry, attributes: GeometryBuffers['attributes']): void {
  const entries = Object.entries(attributes);
  const stride = entries.reduce((sum, [, a]) => sum + a.itemSize, 0);
  const count = geometry.getAttribute('position').count;
  const data = new Float32Array(count * stride);
  let offset = 0;
  for (const [, { array, itemSize }] of entries) {
    for (let v = 0; v < count; v++) {
      for (let c = 0; c < itemSize; c++) data[v * stride + offset + c] = array[v * itemSize + c]!;
    }
    offset += itemSize;
  }
  const buffer = new InterleavedBuffer(data, stride);
  offset = 0;
  for (const [name, { itemSize }] of entries) {
    geometry.setAttribute(name, new InterleavedBufferAttribute(buffer, itemSize, offset));
    offset += itemSize;
  }
}

/** The ride attributes (ADR 0025) a riding Climber's materials read: vec3 each. */
const RIDE_ATTRIBUTES = ['aHostWind', 'aHostOrigin', 'aHostGrowth', 'aHostThicken', 'aHostPhase'] as const;

/**
 * Buffers with every ride attribute, zero (riding nothing) where they had none: a riding Climber's materials
 * read them on every part, whichever parts happen to cling to the Tree after a Re-route.
 */
function withRideAttributes(buffers: GeometryBuffers): GeometryBuffers {
  if (buffers.attributes.aHostGrowth) return buffers;
  const count = buffers.positions.length / 3;
  const attributes = { ...buffers.attributes };
  for (const name of RIDE_ATTRIBUTES) attributes[name] = { array: new Float32Array(count * 3), itemSize: 3 };
  return { ...buffers, attributes };
}

function toBufferGeometry(buffers: GeometryBuffers): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(buffers.positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(buffers.normals, 3));
  geometry.setAttribute('uv', new BufferAttribute(buffers.uvs, 2));
  if (buffers.colors) geometry.setAttribute('color', new BufferAttribute(buffers.colors, 3));
  setPartAttributes(geometry, buffers.attributes);
  geometry.setIndex(new BufferAttribute(buffers.indices, 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

function plantMesh<M extends Material>(name: string, geometry: BufferGeometry, material: M): Mesh<BufferGeometry, M> {
  const mesh = new Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.onBeforeRender = (renderer) => assertWebGPURenderer(renderer);
  return mesh;
}

/** Per-plant state a Plant starts with. */
export interface PlantOptions {
  /** Growth, 0 (sapling) .. 1 (fully grown, default). */
  growth?: number;
  /** Season, 0 (first day of spring, default) .. 1 (last day of winter). */
  season?: number;
  /** The Wind this tree sways with. Default: the scene-wide {@link sceneWind}. */
  wind?: Wind;
  /**
   * Where this tree's textures load from (base path / per-URL overrides); takes precedence over
   * the app-wide `setTextureOptions`. Only Definitions with textures (e.g. the realistic Style) use it.
   */
  textures?: TextureOptions;
  /** The Tree Shader Hook per tree part (see {@link Plant.shaderHooks}). Default: none. */
  shaderHooks?: PlantShaderHooks;
}

/**
 * @internal What a Climber Rides (ADR 0025): its Host Tree and where the Tree sits in the Climber's space
 * (Tree space → Climber space), as it was routed. Given by `createPlant`.
 */
export interface PlantRide {
  tree: Plant;
  toClimber: Matrix4;
}

/** The events a Plant dispatches. */
export interface PlantEventMap extends Object3DEventMap {
  /**
   * A Climber's Re-route is in place (ADR 0030): `plant.data` is the new routing's and its transition starts.
   * `replayed` lists the Strands that were cut and replayed (empty when the change touched none).
   */
  rerouted: { replayed: string[] };
}

/**
 * @internal A Climber's Re-routes as its Plant drives them (given by `createPlant`; see `ClimberRerouter`):
 * the Host Watch's look per frame and the app's reports.
 */
export interface PlantReroutes {
  readonly rerouting: boolean;
  readonly settled: Promise<void>;
  /** The Host Watch's look. */
  look(): void;
  hostChanged(object?: Object3D): void;
  setHost(host: Host | undefined): void;
  dispose(): void;
}

/** A Re-route transition that is playing: its incoming meshes, and what ends it. */
interface Playing {
  start: number;
  duration: number;
  incoming: Mesh[];
  /** The plain new geometry, put in place when it ends. */
  after: PlantData;
  levels: ClimberLevels;
  timer: ReturnType<typeof setTimeout>;
  resolve: () => void;
}

/** Default length of a Re-route transition, seconds (ADR 0030): a third shrinking back, then growing out. */
export const DEFAULT_TRANSITION = 1.5;

const clock = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
/** What a Climber grows over (see {@link Plant.hostKind}). */
export type PlantHostKind = 'tree' | 'objects' | 'points' | 'none';

/** A riding Climber's link to its Host Tree, on the GPU. */
interface Riding extends RideFrame {
  tree: Plant;
  toHost: UniformNode<'mat4', Matrix4>;
  toClimber: UniformNode<'mat4', Matrix4>;
  /** The Tree's base point in the Climber's space. */
  base: UniformNode<'vec3', Vector3>;
  /** 1 while the Climber follows the Tree's Season, 0 once the app overrides it. */
  follow: UniformNode<'float', number>;
}

/**
 * A generated Plant as a three.js object (a tree is a Plant with Habit Tree; there is no separate
 * Tree class). Add it to a scene rendered by `WebGPURenderer`; `isPlant` marks it.
 * `growth`, `season` and the Wind only update uniforms: no regeneration, no recompile.
 */
export class Plant<out D extends PlantDefinition = PlantDefinition> extends ShaderHookedGroup<PlantEventMap> {
  readonly isPlant = true;
  private def: D;
  private seedValue: number;
  private palette: LeafPalette | null;
  private plantData: PlantData<SkeletonOf<D>>;
  private dataVersion = 0;
  /** Trunk and branches. */
  readonly wood: Mesh<BufferGeometry, Material>;
  /** Leaf cards (empty geometry for a bare tree). */
  readonly leaves: Mesh<BufferGeometry, MeshStandardNodeMaterial>;
  /** Fruit (empty geometry when the Definition has no Fruit). */
  readonly fruit: Mesh<BufferGeometry, MeshStandardNodeMaterial>;
  /**
   * Flowers (ADR 0026; empty geometry when the Definition has no Flowers). The Flowers toggle: set
   * `flowers.visible = false` to switch them off (as `fruit.visible` does for Fruit).
   */
  readonly flowers: Mesh<BufferGeometry, MeshStandardNodeMaterial>;
  /** This tree's Growth uniform (read by the wood, leaf, Fruit and Flower materials' `positionNode`). */
  readonly growthUniform: UniformNode<'float', number>;
  /** The Season uniform the leaf, Fruit and Flower materials read (shared nodes may reference it). */
  readonly seasonUniform: SeasonUniform;
  /**
   * This tree's response to the Wind, from `definition.wind`; `windResponse.set(...)` changes it live. A
   * Climber riding a Host Tree sways where it clings with the Tree's response; its own only sways its free parts.
   */
  readonly windResponse: WindResponse;
  /** @internal The Wind binding this Plant's materials sway with (a riding Climber sways with its Host Tree's). */
  readonly windBinding: WindBinding;
  /** Whether the app chose this Plant's Wind (the `wind` option or setter), rather than following its Host Tree's. */
  private ownWind: boolean;
  private riding: Riding | null;
  /** The Climbers riding this Tree (ADR 0025), in the order they were created; removed when disposed. */
  private readonly riderSet = new Set<Plant>();
  /**
   * @internal What this Climber grows over (ADR 0033 `host` in a Baked Plant's root): `tree` when it Rides a
   * Host Tree, else `objects` (Host objects given), `points` (Attachment Points only) or `none`. Set by
   * `createPlant`; always `none` for other Habits.
   */
  hostKind: PlantHostKind = 'none';
  private features!: LiveMaterialFeatures;
  private glow!: InnerGlowUniforms | null;
  protected hooks!: LiveShaderHooks;
  /** Where a Climber roots, in its own space (ADR 0036 `plantPosition`): follows its Re-routes. */
  private readonly rootingPoint = uniform(new Vector3());
  private readonly textures: TextureOptions | undefined;
  private strandLevels: StrandDetailLevels | null = null;
  private reroutes: PlantReroutes | null = null;
  /** A Climber's current Full level (its data and Strand chunks), which a Re-route transition starts from. */
  private climberLevel: ClimberLevel | null = null;
  private transitionDuration = DEFAULT_TRANSITION;
  private playing: Playing | null = null;
  private readonly reroute: { shrink: UniformNode<'float', number>; grow: UniformNode<'float', number> } = { shrink: uniform(1), grow: uniform(1) };
  private lastFrame: number | undefined = undefined;

  /**
   * Resolves once every texture of this tree has loaded (at once for a tree without textures);
   * rejects if one fails. Await it before a first render that must show the textures. A regrown Plant's
   * new textures are not awaited by it.
   */
  readonly ready: Promise<void>;

  constructor(definition: D, data: PlantData<SkeletonOf<D>>, options: PlantOptions = {}, ride?: PlantRide) {
    super();
    this.name = 'Plant';
    this.def = definition;
    this.seedValue = data.seed;
    this.plantData = data;
    this.palette = pickLeafPalette(definition, data.seed);
    this.textures = options.textures;

    this.growthUniform = uniform(clampGrowth(options.growth ?? 1));
    this.seasonUniform = uniform(0);
    this.riding = ride ? ridingOf(ride) : null;
    ride?.tree.riderSet.add(this);
    // A riding Climber sways in its Host Tree's Wind unless given its own.
    this.ownWind = options.wind !== undefined;
    this.windBinding = new WindBinding(options.wind ?? ride?.tree.wind ?? sceneWind);
    this.windResponse = new WindResponse(definition.wind, {
      height: data.windHeight,
      phase: seedRandom(data.seed, 'wind') * Math.PI * 2,
    });

    // The meshes keep their identity for the Plant's life; their materials are made by `dress`.
    const placeholder = () => new MeshStandardNodeMaterial();
    this.wood = plantMesh('wood', this.geometryOf(data.wood), placeholder());
    this.leaves = plantMesh('leaves', this.geometryOf(data.leaves), placeholder());
    this.fruit = plantMesh('fruit', this.geometryOf(data.fruit), placeholder());
    this.flowers = plantMesh('flowers', this.geometryOf(data.flowers), placeholder());
    this.add(this.wood, this.leaves, this.fruit, this.flowers);
    for (const mesh of [this.wood, this.leaves, this.fruit, this.flowers]) {
      mesh.onBeforeRender = (renderer, scene, camera) => this.beforeRender(webgpuRenderer(renderer), scene, camera, mesh);
    }
    this.dress(options.shaderHooks ?? {});
    this.ready = this.texturesReady();
    this.ownSeason = options.season !== undefined;
    this.seasonUniform.value = checkedSeason(options.season ?? 0);
    if (this.riding) this.riding.follow.value = this.ownSeason ? 0 : 1;
  }

  /** Whether the app set this Climber's Season (the `season` option or setter) rather than following its Host Tree's. */
  private ownSeason: boolean;

  /** The Plant Definition this Plant was grown from (a regrown Plant's new one, see {@link regrow}). */
  get definition(): D {
    return this.def;
  }

  /** The Seed that picked this individual plant within the Definition's ranges. */
  get seed(): number {
    return this.seedValue;
  }

  /**
   * The Leaf Palette this tree's Seed picked from the Definition's `season.leafPalettes` (its leaf colours
   * across Season and accent); null without Leaf Palettes. See `pickLeafPalette`.
   */
  get leafPalette(): LeafPalette | null {
    return this.palette;
  }

  /**
   * The Host Tree this Climber Rides (ADR 0025): the first tree.js Tree among its Host's objects. It sways,
   * grows and changes Season with that Tree on the GPU. null for a Climber on other Hosts and for other Habits.
   */
  get hostTree(): Plant | null {
    return this.riding?.tree ?? null;
  }

  private texturesReady(): Promise<void> {
    const bark = this.wood.material as MeshStandardNodeMaterial;
    const textures = [bark.map, bark.normalMap, this.leaves.material.map].filter((t) => t !== null);
    const ready = Promise.all(textures.map(textureReady)).then(() => undefined);
    ready.catch(() => {}); // only reported to whoever awaits it
    return ready;
  }

  /**
   * Makes (or makes again, for a regrown Plant or a Climber that Rides another Tree) the materials of the
   * Plant's four meshes from its Definition, Seed, data and ride, with `hooks` as its own Shader Hooks. The
   * uniforms the app and riding Climbers hold (Growth, Season, Wind) stay the same objects.
   */
  private dress(hooks: PlantShaderHooks): void {
    const definition = this.def;
    const data = this.plantData;
    // What this Seed's tree is drawn with: the Definition with its picked Leaf Palette's colours.
    const look = definitionForSeed(definition, data.seed);
    const riding = this.riding;
    // A riding Climber's own Growth is capped by its Host Tree's (ADR 0025).
    const growth = riding ? this.growthUniform.min(riding.tree.growthUniform) : this.growthUniform;
    const bark = createBarkMaterial(look, this.textures, growth);
    const leaf = createLeafMaterial(look, this.textures);
    // A Climber grows along its Host, never scaled about its Rooting Point (ADR 0029).
    // A Climber's Re-route transition plays through the Growth reveal (ADR 0030).
    const grows = { ...growthOptionsOf(definition.habit), ...(definition.habit === 'climber' && { reroute: this.reroute as RerouteUniforms }) };
    // Riding a Host Tree (ADR 0025): the parts that cling move with the Tree's wood as it grows (every part of
    // a riding Climber carries the ride attributes, see `geometryOf`).
    const ridden = (position: Node<'vec3'>) => (riding ? rideGrowthPosition(riding.tree.growthUniform, position, riding.base) : position);
    bark.positionNode = ridden(growthPosition(growth, undefined, grows));
    leaf.positionNode = ridden(growthPosition(growth, undefined, grows));
    const fruit = createFruitMaterial(look);
    const flowers = createFlowerMaterial(look);

    // Season: a riding Climber follows its Host Tree's unless the app overrides it (ADR 0025); the look comes
    // from its own Season Profile.
    const own = this.seasonUniform;
    const seasonNode = riding ? select(riding.follow.greaterThan(0.5), riding.tree.seasonUniform, own) : own;
    const leafSeason = createSeasonNodes(look.season, seasonNode);
    // A Climber's newest leaves are young-green just behind each tip (ADR 0029).
    if (definition.habit === 'climber') leafSeason.color = youngLeafColor(leafSeason.color, growth);
    applySeasonToLeafMaterial(leaf, leafSeason);
    // Fruit: Season scales it about its attachment point, then Growth, then Wind (with its twig).
    const fruitSeason = createFruitSeasonNodes(look.season, seasonNode);
    fruit.colorNode = fruitSeason.color;
    fruit.positionNode = ridden(growthPosition(growth, fruitSeason.position, grows));
    // Flowers: as Fruit, from the flower tracks; they ride their twig in the Wind (a raceme also swings).
    const flowerSeason = createFlowerSeasonNodes(look.season, seasonNode);
    flowers.colorNode = flowerSeason.color;
    flowers.positionNode = ridden(growthPosition(growth, flowerSeason.position, grows));

    // Wind: the Plant's own sway, plus (riding a Host Tree) the Tree's sway where its parts cling.
    const pendulum = definition.flowers?.type === 'raceme';
    const windOf = (frame: { pendulum?: boolean; time?: Node<'float'> }) => {
      const offset = windOffset(this.windBinding, this.windResponse, frame);
      if (!riding) return offset;
      return offset.add(rideWindOffset(riding.tree.windBinding, riding.tree.windResponse, riding, frame.time));
    };
    const parts: [NodeMaterial, { pendulum?: boolean }][] = [
      [bark, {}],
      [leaf, {}],
      [fruit, {}],
      [flowers, { pendulum }],
    ];
    for (const [material, frame] of parts) {
      const now = windOf(frame);
      applyWind(material, now);
      // Wind-aware velocity (ADR 0011): only read by a scene pass with a velocity channel.
      setWindMotion(material.positionNode as Node, {
        source: this.windBinding,
        offset: now,
        shift: (previous: Node<'float'>) => windOf({ ...frame, time: previous }).sub(now),
      });
    }
    // Inner Glow (enchanted shading only): pulses with the shared Wind time, out of phase per tree by Seed.
    const glow = innerGlowOf(look);
    const before = this.glow;
    this.glow = glow && innerGlowUniforms(glow);
    if (this.glow) {
      // A Plant dressed again for its ride keeps the strengths the app tuned.
      if (before && definition === this.dressedFor) {
        this.glow.leaf.value = before.leaf.value;
        this.glow.veins.value = before.veins.value;
      }
      applyInnerGlow(this.glow, {
        bark,
        leaf,
        definition: look,
        crown: data.crown,
        growth,
        season: seasonNode,
        time: this.windBinding.uniforms.time,
        phase: uniform(seedRandom(data.seed, 'inner-glow') * Math.PI * 2),
      });
    }
    const tuned = definition === this.dressedFor ? this.features?.values : undefined;
    this.features = new LiveMaterialFeatures(definition, [{ leaf, materials: [bark, leaf, fruit, flowers], crown: data.crown, growth }]);
    if (tuned?.crownNormals !== undefined) this.features.crownNormals = tuned.crownNormals;
    if (tuned?.translucency) this.features.translucency = tuned.translucency;
    if (tuned?.occlusion) this.features.occlusionStrength = tuned.occlusion.strength;
    // Hooks get the Season and Growth the Plant is drawn with, and where it roots (ADR 0036): a Climber's
    // Rooting Point is settled on its Host, so it is not the Plant's origin.
    const skeleton = data.skeleton;
    if (skeleton.habit === 'climber') this.rootingPoint.value.fromArray(skeleton.rootingPoint);
    const plantPosition = skeleton.habit === 'climber' ? (modelWorldMatrix.mul(vec4(this.rootingPoint, 1)).xyz as Node<'vec3'>) : undefined;
    const inputs = { habit: definition.habit, season: seasonNode, growth, plantPosition };
    const meshes: [Mesh, NodeMaterial][] = [
      [this.wood, bark],
      [this.leaves, leaf],
      [this.fruit, fruit],
      [this.flowers, flowers],
    ];
    for (const [mesh, material] of meshes) {
      (mesh.material as Material | undefined)?.dispose();
      mesh.material = material;
      // Detail Level twins and transition meshes draw with their Full mesh's material.
      for (const child of mesh.children) if (child instanceof Mesh) child.material = material;
    }
    this.hooks?.dispose();
    this.hooks = new LiveShaderHooks(
      [
        partHookTarget('bark', bark, this.wood.geometry, inputs),
        partHookTarget('leaves', leaf, this.leaves.geometry, inputs),
        partHookTarget('fruit', fruit, this.fruit.geometry, inputs),
        partHookTarget('flowers', flowers, this.flowers.geometry, inputs),
      ],
      definition.materials.shading,
      hooks,
    );
    this.dressedFor = definition;
  }

  /** The Definition the materials were last made for (live-tuned values carry over while it stays). */
  private dressedFor: D | null = null;

  /**
   * Regrows this Tree or Shrub in place with another Seed and/or Definition (of the same Habit): its geometry
   * and materials are made anew, as `createPlant` makes them for that Definition and Seed, while the object,
   * its place in the scene, Growth, Season, Wind and Shader Hooks stay. The Climbers riding it see the new
   * wood themselves (through {@link version}) and replay over it (ADR 0030), so the app does not call
   * `hostChanged`. Throws a `DefinitionError` for an invalid Definition, a TypeError for another Habit and on a
   * Climber (give it a new Host with `setHost` instead).
   */
  regrow(options: { seed?: number; definition?: PlantDefinitionInput | PlantDefinition }): void {
    if (this.def.habit === 'climber') throw new TypeError('A Climber is not regrown: give it a new Host with setHost, or create a new Climber');
    const definition = options.definition === undefined ? this.def : (parseDefinition(options.definition) as PlantDefinition);
    if (definition.habit !== this.def.habit) throw new TypeError(`A Plant of Habit ${this.def.habit} cannot be regrown as Habit ${definition.habit}: create a new Plant`);
    const seed = options.seed ?? this.seedValue;
    const data = generatePlant(definition, seed, {}) as PlantData<SkeletonOf<D>>;
    this.def = definition as D;
    this.seedValue = seed;
    this.palette = pickLeafPalette(definition, seed);
    this.windResponse.set(definition.wind);
    this.windResponse.uniforms.height.value = data.windHeight;
    this.windResponse.uniforms.phase.value = seedRandom(seed, 'wind') * Math.PI * 2;
    this.replaceData(data);
    this.dress(this.hooks.hooks);
  }

  /**
   * @internal Gives a standalone Climber its per-Strand Detail Levels (ADR 0032): `levels.full` must be
   * the data this Plant was built from. See `CreatePlantOptions.lod`.
   */
  useStrandDetailLevels(levels: ClimberLevels, settings: ClimberLodSettings): void {
    const full = { wood: this.wood, leaves: this.leaves, fruit: this.fruit, flowers: this.flowers };
    const lod = new StrandDetailLevels(settings, this, full, levels, (buffers, of) => {
      const mesh = plantMesh(of.name, toBufferGeometry(buffers), of.material as Material);
      mesh.onBeforeRender = (renderer, scene, camera) => lod.beforeRender(webgpuRenderer(renderer), scene, camera, mesh);
      return mesh;
    });
    this.strandLevels = lod;
  }

  /**
   * A Climber's Host Watch looks whenever the scene's matrices are updated (each frame the renderer draws the
   * scene, whether or not the Climber is in view or has anything to draw): a few number compares (ADR 0030).
   */
  override updateMatrixWorld(force?: boolean): void {
    super.updateMatrixWorld(force);
    this.reroutes?.look();
  }

  /** Before any of the Plant's own meshes is drawn: Detail Levels, and (once per frame) a Climber's transition. */
  private beforeRender(renderer: Renderer, scene: Scene | null, camera: Camera | null, mesh: Mesh): void {
    this.strandLevels?.beforeRender(renderer, scene, camera, mesh);
    if (!this.playing) return;
    const frame = (renderer.info as { frame?: number } | undefined)?.frame;
    if (frame !== undefined && frame === this.lastFrame) return;
    this.lastFrame = frame;
    if (this.playing) {
      // A third of the time the cut parts shrink back, then the new ones grow out.
      const t = Math.min((clock() - this.playing.start) / this.playing.duration, 1);
      this.reroute.shrink.value = 1 - Math.min(t * 3, 1);
      this.reroute.grow.value = Math.max((t * 3 - 1) / 2, 0);
    }
  }

  /** The generator output this Plant is drawn from (pure data); a Climber's changes with every Re-route. */
  get data(): PlantData<SkeletonOf<D>> {
    return this.plantData;
  }

  /**
   * Changes whenever this Plant's data is replaced (a Climber's Re-route, a regrown Tree): a Climber's Host
   * Watch reads it on a host Tree to see it regrown (ADR 0030).
   */
  get version(): number {
    return this.dataVersion;
  }

  /** Draws this Plant from new data (a regrown Tree or Shrub): swaps its geometries and bumps {@link version}. */
  private replaceData(data: PlantData<SkeletonOf<D>>): void {
    this.plantData = data;
    this.dataVersion++;
    this.setGeometries(data);
  }

  private setGeometries(data: PlantData): void {
    for (const part of TRANSITION_PARTS) this.setGeometry(this.partMesh(part), data[part]);
  }

  private setGeometry(mesh: Mesh, buffers: GeometryBuffers): void {
    // Light twins (Detail Levels) belong to the geometry they were made for.
    for (const child of [...mesh.children]) {
      if (child instanceof Mesh) {
        child.geometry.dispose();
        mesh.remove(child);
      }
    }
    mesh.geometry.dispose();
    mesh.geometry = this.geometryOf(buffers);
  }

  private partMesh(part: PlantPart): Mesh {
    return { wood: this.wood, leaves: this.leaves, fruit: this.fruit, flowers: this.flowers }[part];
  }

  private geometryOf(buffers: GeometryBuffers): BufferGeometry {
    return toBufferGeometry(this.riding ? withRideAttributes(buffers) : buffers);
  }

  /**
   * @internal Makes this Climber follow its Host (ADR 0030): `reroutes` watches and re-routes it, `level` is
   * the Full level it was built from, `transition` the transition length in seconds (0 swaps at once).
   */
  useReroutes(reroutes: PlantReroutes, level: ClimberLevel, transition: number): void {
    this.reroutes = reroutes;
    this.climberLevel = level;
    this.transitionDuration = transition;
  }

  /**
   * @internal Puts a Re-route's build in place (ADR 0030): `data` becomes the new routing's at once, and its
   * transition plays (the old routing's kept parts stay, its cut parts shrink back, then the new parts grow
   * out); resolves when it is over. `ride` is the Host Tree the build was routed on and where it now sits in the
   * Climber's space (null: it Rides none); a Climber given a Host that Rides another Tree is dressed for it.
   */
  applyReroute(build: ClimberBuild, ride: PlantRide | null): Promise<void> {
    this.endTransition();
    const before = this.climberLevel;
    const lod = this.strandLevels?.values ?? null;
    this.strandLevels?.dispose();
    this.strandLevels = null;
    this.climberLevel = build.levels.full;
    this.plantData = build.levels.full.data as PlantData<SkeletonOf<D>>;
    this.dataVersion++;
    if (this.ride(ride)) this.dress(this.hooks.hooks);
    else if (this.plantData.skeleton.habit === 'climber') this.rootingPoint.value.fromArray(this.plantData.skeleton.rootingPoint);
    const replayed = Object.keys(build.replayed);
    const duration = this.skipping ? 0 : this.transitionDuration;
    // Settle now holds until the Host change it was asked for is all in place.
    if (!this.reroutes?.rerouting) this.skipping = false;
    if (!(duration > 0) || !before) {
      this.setGeometries(this.plantData);
      if (lod) this.useStrandDetailLevels(build.levels, lod);
      this.dispatchEvent({ type: 'rerouted', replayed });
      return Promise.resolve();
    }
    const { outgoing, incoming } = transitionBuffers(before, build.levels.full, build.replayed);
    const meshes: Mesh[] = [];
    for (const part of TRANSITION_PARTS) {
      const own = this.partMesh(part);
      this.setGeometry(own, outgoing[part]);
      const mesh = plantMesh(`${own.name} (incoming)`, this.geometryOf(incoming[part]), own.material as Material);
      meshes.push(mesh);
    }
    this.add(...meshes);
    this.reroute.shrink.value = 1;
    this.reroute.grow.value = 0;
    const done = new Promise<void>((resolve) => {
      this.playing = {
        start: clock(),
        duration,
        incoming: meshes,
        after: this.plantData,
        levels: build.levels,
        timer: setTimeout(() => this.endTransition(), duration * 1000),
        resolve,
      };
      if (lod) this.playingLod = lod;
    });
    this.dispatchEvent({ type: 'rerouted', replayed });
    return done;
  }

  /**
   * Rides `ride` from now on (ADR 0025): updates where the Tree sits, or switches to another Tree (or to none, or
   * from none). True when the Tree changed, so the materials must be made for it.
   */
  private ride(ride: PlantRide | null): boolean {
    const riding = this.riding;
    if (riding && ride && riding.tree === ride.tree) {
      riding.toClimber.value.copy(ride.toClimber);
      riding.toHost.value.copy(ride.toClimber).invert();
      riding.base.value.setFromMatrixPosition(ride.toClimber);
      return false;
    }
    if (!riding && !ride) return false;
    riding?.tree.riderSet.delete(this);
    this.riding = ride && ridingOf(ride);
    if (this.riding) this.riding.follow.value = this.ownSeason ? 0 : 1;
    ride?.tree.riderSet.add(this);
    if (!this.ownWind) this.windBinding.wind = ride?.tree.wind ?? sceneWind;
    return true;
  }

  private playingLod: ClimberLodSettings | null = null;
  /** Settle now was asked while a Re-route waits or runs: it swaps in without a transition. */
  private skipping = false;

  /** Ends a playing transition at once: the plain new geometry takes over. */
  private endTransition(): void {
    const playing = this.playing;
    if (!playing) return;
    this.playing = null;
    clearTimeout(playing.timer);
    for (const mesh of playing.incoming) {
      mesh.geometry.dispose();
      this.remove(mesh);
    }
    this.reroute.shrink.value = 1;
    this.reroute.grow.value = 1;
    this.setGeometries(playing.after);
    const lod = this.playingLod;
    this.playingLod = null;
    if (lod) this.useStrandDetailLevels(playing.levels, lod);
    playing.resolve();
  }

  /**
   * Settle now (ADR 0038): skips a Climber's Re-route transition. One that plays ends at once (the new routing
   * takes over), and a Re-route that still waits or runs swaps in without one; the routing itself still has to
   * finish, so await {@link settled} for that. Later Host changes play their transition again. Does nothing
   * for other Habits.
   */
  settleNow(): void {
    if (!this.reroutes) return;
    if (this.reroutes.rerouting) this.skipping = true;
    this.endTransition();
  }

  /** True while a Climber's Host change waits for, or is in, a Re-route (ADR 0030). Always false for other Habits. */
  get rerouting(): boolean {
    return this.reroutes?.rerouting ?? false;
  }

  /**
   * Resolves once this Climber has settled (ADR 0030): no Re-route waits or runs and no transition plays. Then it
   * is identical to a fresh `createPlant` with the same Definition, Seed and Host. At once for other Habits.
   */
  get settled(): Promise<void> {
    return this.reroutes?.settled ?? Promise.resolve();
  }

  /**
   * Tells a Climber its Host changed in a way the Host Watch cannot see (ADR 0030): `object` (a Host object or
   * Clear Zone whose vertices were edited in place, say) is re-read whatever the watch saw; without one, objects
   * added to or removed from `host.objects`, `host.points` or `host.clear` are found. A Re-route follows.
   * Does nothing for other Habits.
   */
  hostChanged(object?: Object3D): void {
    this.reroutes?.hostChanged(object);
  }

  /**
   * Gives a Climber a new Host (ADR 0030): it re-routes on it, as a fresh `createPlant` would. The old routing
   * stays on show until the new one is ready. A Host with another Tree to Ride (or none where it rode one, or one
   * where it rode none) switches its ride then: it sways, grows and changes Season with the new Tree from there.
   * Throws a TypeError for other Habits, which have no Host.
   */
  setHost(host: Host | undefined): void {
    if (!this.reroutes) throw new TypeError(`A Plant of Habit ${this.definition.habit} has no Host (only a Climber does)`);
    this.reroutes.setHost(host);
  }

  /**
   * A standalone Climber's Detail Level settings (a copy, ADR 0032), null without lod. Setting `light` or
   * `camera` (the other kept) takes effect on the next frame, without a rebuild. Throws a RangeError for
   * an invalid distance (keeping the old one), and on a Plant without lod (switching it on needs a new Plant).
   */
  get lod(): ClimberLodSettings | null {
    return this.strandLevels?.values ?? null;
  }

  set lod(value: Partial<ClimberLodSettings>) {
    if (!this.strandLevels) throw new Error('This Plant has no Detail Levels: pass `lod` to createPlant for a Climber (switching them on needs a new Plant)');
    this.strandLevels.update(value);
  }

  /**
   * Crown Normals amount (0..1), from the Definition's `materials.leaf.crownNormals`; null when it is off.
   * Setting it (clamped to 0..1) only writes a uniform: no regeneration, no recompile. Throws on a
   * tree without Crown Normals (switching the feature on needs a new tree).
   */
  get crownNormals(): number | null {
    return this.features.crownNormals;
  }

  set crownNormals(value: number) {
    this.features.crownNormals = value;
  }

  /**
   * Leaf Translucency settings (a copy), from the Definition's `materials.leaf.translucency`; null when it
   * is off. Setting any of them (each clamped to 0..1, the others kept) only writes uniforms: no
   * regeneration, no recompile. Throws on a tree without Leaf Translucency.
   */
  get translucency(): TranslucencyDefinition | null {
    return this.features.translucency;
  }

  set translucency(value: Partial<TranslucencyDefinition>) {
    this.features.translucency = value;
  }

  /**
   * Inner Glow strengths (a copy), from the Definition's `materials.innerGlow`; null when the tree draws
   * none (no Inner Glow, or a shading other than `enchanted`). Setting any of them (each clamped to 0..MAX_INNER_GLOW,
   * the others kept) only writes uniforms: no regeneration, no recompile. Throws on a tree without one.
   */
  get innerGlow(): InnerGlowDefinition | null {
    return this.glow && { leaf: this.glow.leaf.value, veins: this.glow.veins.value };
  }

  set innerGlow(value: Partial<InnerGlowDefinition>) {
    if (!this.glow) throw new Error('This tree draws no Inner Glow (it needs materials.innerGlow and the enchanted shading)');
    const clamp = (v: number) => Math.min(Math.max(v, 0), MAX_INNER_GLOW);
    if (value.leaf !== undefined) this.glow.leaf.value = clamp(value.leaf);
    if (value.veins !== undefined) this.glow.veins.value = clamp(value.veins);
  }

  /**
   * The Material Features this tree shows, with their current (possibly live-tuned) values: the
   * Definition's (see `materialFeaturesOf`), except that Crown Normals at 0 count as off.
   */
  get materialFeatures(): MaterialFeatures {
    return this.features.values;
  }

  /**
   * Structural Occlusion strength (0..1), from the Definition's `materials.occlusion`; null when it has none.
   * Setting it (clamped to 0..1) only writes a uniform: no regeneration, no recompile. Throws on a tree
   * without Structural Occlusion (there is no baked occlusion to show).
   */
  get occlusionStrength(): number | null {
    return this.features.occlusionStrength;
  }

  set occlusionStrength(value: number) {
    this.features.occlusionStrength = value;
  }

  /**
   * The Wind this tree sways with (shared with every other tree using it). Assigning another
   * Wind only rebinds uniforms: no regeneration, no recompile (except the one-time node-graph rebuild
   * when the tree first follows a Wind that has had a Wind Burst, see `Wind.burst`).
   */
  get wind(): Wind {
    return this.windBinding.wind;
  }

  set wind(value: Wind) {
    this.windBinding.wind = value;
    // Setting the default Wind (a riding Climber's: its Host Tree's) keeps following the default.
    this.ownWind = value !== (this.riding?.tree.wind ?? sceneWind);
  }

  /**
   * Season: 0 (first day of spring) .. 1 (last day of winter); sets leaf colour, leaf coverage,
   * Flowers and Fruit (amount, size, colour) from the Definition's Season Profile. Values outside 0..1 wrap around the year.
   * Only updates a uniform, so it is cheap to animate.
   */
  get season(): number {
    return this.riding && this.followHostSeason ? this.riding.tree.season : this.seasonUniform.value;
  }

  set season(value: number) {
    this.seasonUniform.value = checkedSeason(value);
    this.ownSeason = true;
    if (this.riding) this.riding.follow.value = 0;
  }

  /**
   * Whether this Climber follows its Host Tree's Season (ADR 0025): true by default for a Climber riding a
   * Tree, until the app overrides it (the `season` option, or setting `season`). Set it to true to follow the
   * Tree again. Always false without a Host Tree. Only a uniform: cheap.
   */
  get followHostSeason(): boolean {
    return this.riding?.follow.value === 1;
  }

  set followHostSeason(value: boolean) {
    if (!this.riding) return;
    this.riding.follow.value = value ? 1 : 0;
    this.ownSeason = !value;
  }

  /**
   * How far this tree has grown: 0 (sapling) .. 1 (fully grown); values outside are clamped.
   * Setting it only writes a uniform, so it is cheap to animate every frame.
   */
  get growth(): number {
    return this.growthUniform.value;
  }

  set growth(value: number) {
    this.growthUniform.value = clampGrowth(value);
  }

  /**
   * The Growth this Plant is drawn at: its own `growth`, capped by its Host Tree's for a riding Climber
   * (ADR 0025). Changing the Tree's Growth never re-routes the Climber.
   */
  get effectiveGrowth(): number {
    return this.riding ? Math.min(this.growth, this.riding.tree.growth) : this.growth;
  }

  /** @internal The Climbers riding this Tree (ADR 0025), in the order they were created. Empty for other Plants. */
  get riders(): readonly Plant[] {
    return [...this.riderSet];
  }

  /**
   * @internal Where this riding Climber's Host Tree sits: Tree space → Climber space, as routed (ADR 0025). null
   * without a Host Tree.
   */
  get hostTreeMatrix(): Matrix4 | null {
    return this.riding?.toClimber.value.clone() ?? null;
  }

  /** Frees the GPU resources (geometries and materials) of this tree and removes it from its parent. */
  override dispose(): void {
    this.reroutes?.dispose();
    this.endTransition();
    this.hostTree?.riderSet.delete(this);
    this.hooks.dispose();
    this.strandLevels?.dispose();
    this.traverse((object) => {
      if (object instanceof Mesh) {
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) material.dispose();
      }
    });
    this.removeFromParent();
    super.dispose();
  }
}

/** The GPU link of a Climber to the Host Tree it Rides: uniforms for where the Tree sits, and Season following. */
function ridingOf({ tree, toClimber }: PlantRide): Riding {
  return {
    tree,
    toClimber: uniform(toClimber.clone()),
    toHost: uniform(toClimber.clone().invert()),
    base: uniform(new Vector3().setFromMatrixPosition(toClimber)),
    follow: uniform(1),
  };
}
