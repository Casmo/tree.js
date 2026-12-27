import {
  BufferGeometry,
  DynamicDrawUsage,
  Euler,
  InstancedBufferAttribute,
  InstancedInterleavedBuffer,
  InstancedMesh,
  InterleavedBufferAttribute,
  Matrix4,
  Quaternion,
  StorageInstancedBufferAttribute,
  Vector3,
  type Camera,
  type Mesh,
  type MeshStandardNodeMaterial,
  type Node,
  type Renderer,
  type Scene,
  type UniformNode,
} from 'three/webgpu';
import { and, float, positionGeometry, uniform, varying } from 'three/tsl';
import type { BranchingDefinition, InnerGlowDefinition, LeafPalette, MaterialFeatures, TranslucencyDefinition, PlantDefinition } from '../definition';
import { DefinitionError } from '../definition';
import { generateLightPlant, generatePlant, trunkHeight, type PlantData, type ShrubSkeleton, type TreeSkeleton } from '../generator';
import { createBarkMaterial, createFlowerMaterial, createFruitMaterial, createLeafMaterial } from '../materials';
import { applyInnerGlow, innerGlowOf, innerGlowUniforms, type InnerGlowUniforms } from '../materials/enchanted';
import { LiveMaterialFeatures, type MaterialFeatureNodes, type MaterialFeatureTarget } from '../materials/material-features';
import { LiveShaderHooks, partHookTarget, ShaderHookedGroup, type ShaderHookTarget, type PlantShaderHooks } from '../materials/shader-hooks';
import { assertWebGPURenderer, webgpuRenderer } from '../renderer';
import { applySeasonToLeafMaterial, createFlowerSeasonNodes, createFruitSeasonNodes, createSeasonNodes, definitionForSeed, pickLeafPalette } from '../season';
import { checkedSeason } from '../season/check';
import { clampGrowth } from '../growth';
import { textureReady, type TextureOptions } from '../textures';
import { sceneWind, Wind, WindBinding, WindResponse, type WindSource } from '../wind';
import { checkedDressing, dressedVariants, keptBranchLevels, VariantClimber, type ClimberPartSource, type DressedClimber, type Dressing, type ForestDressing } from './dressing';
import { interleavedGeometry, shareGeometry } from './geometry';
import { impostorBounds, VariantImpostor } from './impostor';
import { impostorHookTarget } from './impostor-material';
import { ForestLod } from './forest-lod';
import { VariantLevels, type DetailLevelUniforms, type LevelPart } from './levels';
import { DetailLevel, resolveForestLod, type ForestLodOptions, type ForestLodSettings, type ForestLodUpdate } from './lod';
import { INSTANCE_ATTRIBUTES, INSTANCE_STRIDE, forestPosition, instanceRotate, instanceState, instancePlantBase, levelVisible } from './nodes';
import {
  delayedGrowth,
  forestPlantKey,
  forestPlantTraits,
  placementPosition,
  shiftedSeason,
  variantSeed,
  type ForestPlacement,
  type ForestPlantTraits,
} from './placement';
import type { VariantTree } from './variant-work';

/** The Definition of a Forest: one Plant Definition of Habit Tree or Shrub (ADR 0032), never mixed. */
export type ForestDefinition = BranchingDefinition;

/**
 * @internal A Variant generated before its Forest is (createForestAsync, ADR 0039): its tree (and Light level, with
 * `lod`) and, on a Dressed Variant, its Climber as routed. The Forest then only builds materials and meshes.
 */
export interface PreparedVariant extends VariantTree {
  climber?: DressedClimber;
}

/** Throws DefinitionError unless `definition` can form a Forest (Habit Tree or Shrub). */
function assertForestDefinition(definition: PlantDefinition): asserts definition is ForestDefinition {
  // Climbers never form a Forest of their own (ADR 0032): they only join one by dressing its Variants.
  if (definition.habit === 'climber') throw new DefinitionError('habit', `must be "tree" or "shrub" for a Forest, got "${definition.habit}" (a Climber dresses a Forest's Variants instead)`);
}

/**
 * @internal Checks a Forest's Definition and options as its constructor does (before any Variant is generated):
 * the Variant count and the parsed dressing. Throws DefinitionError / RangeError.
 */
export function checkedForest(definition: PlantDefinition, options: ForestOptions): { count: number; dressing: Dressing | null } {
  assertForestDefinition(definition);
  const count = options.variants ?? 4;
  if (!Number.isInteger(count) || count < 1) throw new RangeError(`Forest variants must be an integer >= 1, got ${count}`);
  return { count, dressing: checkedDressing(options.dress) };
}

/** Options of {@link createForest}. */
export interface ForestOptions {
  /** How many Variants (distinct trees, each drawn instanced) the forest is made of. Default 4. */
  variants?: number;
  /** The forest seed: picks the Variants and every tree's Variant and offsets. Default 0. */
  seed?: number;
  /** Growth every tree starts at, 0..1. Default 1 (fully grown). */
  growth?: number;
  /** Season every tree starts at, 0..1. Default 0. */
  season?: number;
  /** The Wind the forest sways with. Default: the scene-wide `sceneWind`. */
  wind?: Wind;
  /** Where the Definition's textures load from (as `createTree(..., { textures })`). */
  textures?: TextureOptions;
  /**
   * Detail Levels (ADR 0010): draw far trees Light and as Impostors, with a cross-fade. `true` derives
   * the switch distances from the tallest Variant's trunk height. Missing or false: the forest draws
   * every tree in full, exactly as without this option. WebGPU only: on WebGPURenderer's WebGL2
   * fallback it is ignored (one console warning). Switching it on or off needs a new Forest.
   */
  lod?: boolean | ForestLodOptions;
  /** The Tree Shader Hook per tree part (see {@link Forest.shaderHooks}). Default: none. */
  shaderHooks?: PlantShaderHooks;
  /**
   * Dresses a share of the Variants with a Climber Species (Dressed Variants, ADR 0032): each one's Climber
   * is routed once on that Variant's tree (or Shrub) and drawn instanced with every Plant drawn from it.
   * Placing, moving, adding or removing Plants never re-routes it. Default: no dressing.
   */
  dress?: ForestDressing;
  /** The Forest-wide Climber Growth the Dressed Variants' Climbers start at, 0..1 (see {@link Forest.climberGrowth}). Default 1. */
  climberGrowth?: number;
}

/** What the GPU draws one tree with (after its offsets). */
export interface ForestInstanceState {
  growth: number;
  season: number;
  windPhase: number;
}

const MIN_CAPACITY = 16;
// Room for Wind sway in the instance bounding spheres (fraction of the trunk height).
const WIND_BOUNDS = 0.35;

/**
 * One tree of a {@link Forest}. Its Variant and offsets come from the forest seed and its key
 * only. `growth` and `season` are what the app sets on this tree; the tree draws them with its
 * offsets applied (see {@link Forest.instanceState}).
 */
export class ForestPlant implements ForestPlantTraits {
  /** The tree's id as a string, or `@x,y,z` (position in mm) when it was placed without an id. */
  readonly key: string;
  readonly placement: Readonly<ForestPlacement>;
  readonly variant: number;
  readonly growthDelay: number;
  readonly seasonShift: number;
  readonly windPhase: number;
  /** @internal Slot in the Variant's instance buffers. */
  slot = -1;
  /** @internal The Variant drawing this tree, null once it is removed. */
  owner: ForestVariant | null = null;
  private growthValue: number;
  private seasonValue: number;

  /** @internal Use {@link Forest.addPlant}. */
  constructor(
    key: string,
    placement: ForestPlacement,
    traits: ForestPlantTraits,
    state: { growth: number; season: number },
    private readonly onChange: (tree: ForestPlant) => void,
  ) {
    this.key = key;
    this.placement = placement;
    this.variant = traits.variant;
    this.growthDelay = traits.growthDelay;
    this.seasonShift = traits.seasonShift;
    this.windPhase = traits.windPhase;
    this.growthValue = clampGrowth(state.growth);
    this.seasonValue = checkedSeason(state.season);
  }

  /** Growth set on this tree, 0..1 (clamped). Only rewrites this tree's instance data. */
  get growth(): number {
    return this.growthValue;
  }

  set growth(value: number) {
    this.growthValue = clampGrowth(value);
    this.onChange(this);
  }

  /** Season set on this tree, 0..1 (wraps around the year). Only rewrites this tree's instance data. */
  get season(): number {
    return this.seasonValue;
  }

  set season(value: number) {
    this.seasonValue = checkedSeason(value);
    this.onChange(this);
  }
}

/**
 * One Variant of a Forest: one Seed's tree, drawn once per tree that uses it with an instanced
 * wood mesh, an instanced leaf mesh and, when the Definition has Fruit or Flowers, an instanced fruit
 * and flowers mesh (one draw call per material). All of them share one instance matrix buffer.
 */
export class ForestVariant {
  readonly index: number;
  readonly seed: number;
  readonly data: PlantData<TreeSkeleton | ShrubSkeleton>;
  /** This Variant's response to the Wind (trunk height from its Seed; each tree has its own phase). */
  readonly windResponse: WindResponse;
  /** The Leaf Palette this Variant's Seed picked (as `Tree.leafPalette`); null without Leaf Palettes. */
  readonly leafPalette: LeafPalette | null;
  /** The Inner Glow this Variant draws (as `Tree.innerGlow`, not tunable); null without one or outside the enchanted shading. */
  readonly innerGlow: InnerGlowDefinition | null;
  readonly barkMaterial: MeshStandardNodeMaterial;
  readonly leafMaterial: MeshStandardNodeMaterial;
  /** Fruit material, null when the Definition has no Fruit. */
  readonly fruitMaterial: MeshStandardNodeMaterial | null;
  /** Flower material, null when the Definition has no Flowers. */
  readonly flowerMaterial: MeshStandardNodeMaterial | null;
  /** The Climber this Variant is dressed with (a Dressed Variant, ADR 0032); null when it is not dressed. */
  readonly climber: VariantClimber | null;
  /** The trees drawn as this Variant, in instance order. */
  readonly plants: ForestPlant[] = [];
  private woodMesh!: InstancedMesh<BufferGeometry, MeshStandardNodeMaterial>;
  private leafMesh!: InstancedMesh<BufferGeometry, MeshStandardNodeMaterial>;
  private fruitMesh: InstancedMesh<BufferGeometry, MeshStandardNodeMaterial> | null = null;
  private flowerMesh: InstancedMesh<BufferGeometry, MeshStandardNodeMaterial> | null = null;
  private instanceData!: InstancedInterleavedBuffer;
  private readonly woodSource: BufferGeometry;
  private readonly leafSource: BufferGeometry;
  private readonly fruitSource: BufferGeometry | null;
  private readonly flowerSource: BufferGeometry | null;
  private readonly definition: ForestDefinition;
  /** @internal The Detail Levels this Variant draws its trees with; null until they are drawn (lod set, on WebGPU). */
  levels: VariantLevels | null = null;
  /** Vertex data of the Light level (null until Detail Levels are drawn). */
  private lightSources: BufferGeometry[] = [];
  /** The Inner Glow strengths every Detail Level of this Variant draws with (its materials' and its Impostor's); null without one. */
  private readonly glowUniforms: InnerGlowUniforms | null;
  /** The Light level generated already (createForestAsync), until Detail Levels are drawn. */
  private preparedLight: PlantData<TreeSkeleton | ShrubSkeleton> | null;
  /** @internal The Impostor of this Variant (atlases and card material); null until Detail Levels are drawn. */
  impostor: VariantImpostor | null = null;

  constructor(
    private readonly forest: Forest,
    definition: ForestDefinition,
    index: number,
    seed: number,
    private readonly wind: WindSource,
    capacity: number,
    private readonly textures?: TextureOptions,
    dressing: Dressing | null = null,
    climberGrowth: Node<'float'> = float(1),
    prepared: PreparedVariant | null = null,
  ) {
    this.index = index;
    this.seed = seed;
    this.leafPalette = pickLeafPalette(definition, seed);
    // What this Seed's tree is drawn with (materials, Impostor): the Definition with its Leaf Palette's colours.
    this.definition = definition = definitionForSeed(definition, seed);
    this.data = prepared?.data ?? (generatePlant(definition, seed) as PlantData<TreeSkeleton | ShrubSkeleton>);
    this.preparedLight = prepared?.light ?? null;
    const height = trunkHeight(this.data.skeleton);
    this.windResponse = new WindResponse(definition.wind, { height, phase: 0 });

    const position = forestPosition(wind, this.windResponse);
    this.barkMaterial = createBarkMaterial(definition, textures, instanceState().growth);
    this.barkMaterial.positionNode = position;
    // Painted Leaf Masses bend their normals in tree space: turned with each instance.
    this.leafMaterial = createLeafMaterial(definition, textures, { toObject: (normal) => instanceRotate(normal) });
    this.leafMaterial.positionNode = position;
    applySeasonToLeafMaterial(this.leafMaterial, createSeasonNodes(definition.season, instanceState().season));
    // Inner Glow (enchanted shading only): each tree pulses out of phase, by its own Wind phase.
    const glow = innerGlowOf(definition);
    this.innerGlow = glow && { ...glow };
    this.glowUniforms = glow && innerGlowUniforms(glow);
    if (this.glowUniforms) {
      const { growth, season, windPhase } = instanceState();
      applyInnerGlow(this.glowUniforms, {
        bark: this.barkMaterial,
        leaf: this.leafMaterial,
        definition,
        crown: this.data.crown,
        growth,
        season,
        time: wind.uniforms.time,
        phase: varying(windPhase) as Node<'float'>,
      });
    }

    this.woodSource = interleavedGeometry(this.data.wood, height * WIND_BOUNDS);
    this.leafSource = interleavedGeometry(this.data.leaves, height * WIND_BOUNDS);

    if (this.data.fruit.indices.length > 0) {
      // As on a Tree: Season scales each Fruit about its attachment point, then Growth and Wind.
      const fruitSeason = createFruitSeasonNodes(definition.season, instanceState().season, positionGeometry);
      this.fruitMaterial = createFruitMaterial(definition);
      this.fruitMaterial.colorNode = fruitSeason.color;
      this.fruitMaterial.positionNode = forestPosition(wind, this.windResponse, fruitSeason.position);
      this.fruitSource = interleavedGeometry(this.data.fruit, height * WIND_BOUNDS);
    } else {
      this.fruitMaterial = null;
      this.fruitSource = null;
    }
    if (this.data.flowers.indices.length > 0) {
      // As Fruit, from the flower tracks (ADR 0026).
      const flowerSeason = createFlowerSeasonNodes(definition.season, instanceState().season, positionGeometry);
      this.flowerMaterial = createFlowerMaterial(definition);
      this.flowerMaterial.colorNode = flowerSeason.color;
      this.flowerMaterial.positionNode = forestPosition(wind, this.windResponse, flowerSeason.position, definition.flowers?.type === 'raceme');
      this.flowerSource = interleavedGeometry(this.data.flowers, height * WIND_BOUNDS);
    } else {
      this.flowerMaterial = null;
      this.flowerSource = null;
    }
    this.climber = dressing
      ? new VariantClimber(dressing.climber, dressing, {
          index,
          seed,
          wood: this.data.wood,
          windResponse: this.windResponse,
          wind,
          climberGrowth,
          boundsMargin: height * WIND_BOUNDS,
          textures,
          routed: prepared?.climber,
        })
      : null;
    this.allocate(capacity);
  }

  /** Instanced mesh of trunks and branches. Replaced (not resized) when the Variant outgrows its capacity. */
  get wood(): InstancedMesh<BufferGeometry, MeshStandardNodeMaterial> {
    return this.woodMesh;
  }

  /** Instanced mesh of the leaves. Replaced along with {@link wood}. */
  get leaves(): InstancedMesh<BufferGeometry, MeshStandardNodeMaterial> {
    return this.leafMesh;
  }

  /** Instanced mesh of the Fruit (null when the Definition has no Fruit). Replaced along with {@link wood}. */
  get fruit(): InstancedMesh<BufferGeometry, MeshStandardNodeMaterial> | null {
    return this.fruitMesh;
  }

  /** Instanced mesh of the Flowers (null when the Definition has no Flowers). Replaced along with {@link wood}. */
  get flowers(): InstancedMesh<BufferGeometry, MeshStandardNodeMaterial> | null {
    return this.flowerMesh;
  }

  /**
   * The Variant's meshes: wood, leaves, (with Fruit) fruit and (with Flowers) flowers, then on a Dressed
   * Variant its Climber's (see {@link VariantClimber.meshes}).
   */
  get meshes(): InstancedMesh<BufferGeometry, MeshStandardNodeMaterial>[] {
    return [this.woodMesh, this.leafMesh, this.fruitMesh, this.flowerMesh, ...(this.climber?.meshes ?? [])].filter((mesh) => mesh !== null);
  }

  get capacity(): number {
    return this.instanceData.count;
  }

  /**
   * @internal What Tree Shader Hooks shade on this Variant: its bark, leaf, Fruit and Flower materials (which draw
   * every Detail Level but Impostor), with each tree's own Season, Growth and position.
   */
  hookTargets(): ShaderHookTarget[] {
    const { season, growth } = instanceState();
    const inputs = () => ({ habit: this.definition.habit, season: varying(season) as Node<'float'>, growth: varying(growth) as Node<'float'>, plantBase: instancePlantBase() });
    const targets = [partHookTarget('bark', this.barkMaterial, this.woodSource, inputs()), partHookTarget('leaves', this.leafMaterial, this.leafSource, inputs())];
    if (this.fruitMaterial && this.fruitSource) targets.push(partHookTarget('fruit', this.fruitMaterial, this.fruitSource, inputs()));
    if (this.flowerMaterial && this.flowerSource) targets.push(partHookTarget('flowers', this.flowerMaterial, this.flowerSource, inputs()));
    if (this.climber) targets.push(...this.climber.hookTargets());
    return targets;
  }

  /** @internal */
  add(tree: ForestPlant): void {
    if (this.plants.length === this.capacity) this.allocate(this.capacity * 2);
    tree.slot = this.plants.length;
    tree.owner = this;
    this.plants.push(tree);
    this.write(tree);
    this.setCount();
  }

  /** @internal Swap-removes a tree: the last tree takes its slot. */
  remove(tree: ForestPlant): void {
    const last = this.plants.pop()!;
    if (last !== tree) {
      last.slot = tree.slot;
      this.plants[last.slot] = last;
      this.write(last);
    }
    tree.slot = -1;
    tree.owner = null;
    this.setCount();
  }

  /** @internal Writes one tree's transform and state into its instance slot. */
  write(tree: ForestPlant): void {
    const i = tree.slot;
    const { placement } = tree;
    const position = new Vector3(...placementPosition(placement));
    const rotation = placement.rotation ?? 0;
    const quaternion = new Quaternion().setFromEuler(
      typeof rotation === 'number' ? new Euler(0, rotation, 0) : new Euler(rotation[0], rotation[1], rotation[2]),
    );
    const scale = placement.scale ?? 1;
    this.woodMesh.setMatrixAt(i, new Matrix4().compose(position, quaternion, new Vector3(scale, scale, scale)));
    this.woodMesh.instanceMatrix.needsUpdate = true;

    const array = this.instanceData.array as Float32Array;
    array.set(
      [
        quaternion.x,
        quaternion.y,
        quaternion.z,
        quaternion.w,
        scale,
        delayedGrowth(tree.growth, tree.growthDelay),
        shiftedSeason(tree.season, tree.seasonShift),
        tree.windPhase,
      ],
      i * INSTANCE_STRIDE,
    );
    this.instanceData.needsUpdate = true;
    this.levels?.write(i, array.subarray(i * INSTANCE_STRIDE, (i + 1) * INSTANCE_STRIDE), [position.x, position.y, position.z]);
    for (const mesh of this.meshes) mesh.boundingSphere = mesh.boundingBox = null;
  }

  /** @internal */
  state(tree: ForestPlant): ForestInstanceState {
    const o = tree.slot * INSTANCE_STRIDE;
    const array = this.instanceData.array as Float32Array;
    return { growth: array[o + 5]!, season: array[o + 6]!, windPhase: array[o + 7]! };
  }

  /**
   * @internal Starts drawing this Variant's trees by Detail Level (ADR 0010): a Full and a Light mesh
   * set, drawn indirectly from the level lists, with the Variant's own materials (which get the
   * cross-fade dither). The instanced meshes stay, hidden, for raycasting and Tree IDs.
   */
  enableDetailLevels(
    uniforms: DetailLevelUniforms,
    settings: Pick<ForestLodSettings, 'lightDefinition' | 'impostorAtlas'>,
    setupMesh: (mesh: Mesh) => void,
    features: MaterialFeatureNodes | null = null,
  ): void {
    if (this.levels) return;
    const bounds = impostorBounds([this.data.wood, this.data.leaves, ...(this.climber ? [this.climber.data.wood, this.climber.data.leaves] : [])]);
    const margin = trunkHeight(this.data.skeleton) * WIND_BOUNDS;
    const levels = new VariantLevels(this.capacity, uniforms, setupMesh, { center: bounds.center, radius: bounds.half + margin });
    const parts = (level: string, wood: BufferGeometry, leaves: BufferGeometry, fruit: BufferGeometry | null, flowers: BufferGeometry | null = null): LevelPart[] => {
      const list: LevelPart[] = [
        { name: `forest wood ${this.index} ${level}`, geometry: wood, material: this.barkMaterial },
        { name: `forest leaves ${this.index} ${level}`, geometry: leaves, material: this.leafMaterial },
      ];
      if (fruit && this.fruitMaterial) {
        list.push({ name: `forest fruit ${this.index} ${level}`, geometry: fruit, material: this.fruitMaterial });
      }
      if (flowers && this.flowerMaterial) {
        list.push({ name: `forest flowers ${this.index} ${level}`, geometry: flowers, material: this.flowerMaterial });
      }
      return list;
    };
    // A Dressed Variant's Climber draws with each level (ADR 0032); Impostors bake it in.
    const climber = (level: string, sources: readonly ClimberPartSource[]): LevelPart[] =>
      sources.map((part) => ({ name: `${part.name} ${this.index} ${level}`, geometry: part.source, material: part.material }));
    levels.setLevel(DetailLevel.Full, [...parts('full', this.woodSource, this.leafSource, this.fruitSource, this.flowerSource), ...climber('full', this.climber?.parts ?? [])]);

    const override = settings.lightDefinition ?? undefined;
    const light = this.preparedLight ?? generateLightPlant(this.definition, this.seed, override);
    this.preparedLight = null;
    this.lightSources = [light.wood, light.leaves, light.fruit, light.flowers].map((buffers) => interleavedGeometry(buffers, margin));
    const [wood, leaves, fruit, flowers] = this.lightSources as [BufferGeometry, BufferGeometry, BufferGeometry, BufferGeometry];
    // About half the Flowers, coarser (ADR 0026); Impostors draw none, they tint by flower rank.
    // The Light Climber: the same routing, thinned, without what clings to the branch level the Light tree drops.
    const climberLight = this.climber?.lightParts(keptBranchLevels(this.definition, override)) ?? [];
    levels.setLevel(DetailLevel.Light, [...parts('light', wood, leaves, this.fruitSource ? fruit : null, this.flowerSource ? flowers : null), ...climber('light', climberLight)]);

    // The Impostor card is set up now (its draw arguments too), but only drawn once baked (`farthest`).
    this.impostor = new VariantImpostor({
      definition: this.definition,
      sources: { wood: this.woodSource, leaves: this.leafSource },
      bounds,
      atlas: settings.impostorAtlas,
      name: `forest impostor ${this.index}`,
      textures: this.textures,
      features: features ? { nodes: features, crown: this.data.crown } : null,
      wind: { source: this.wind, response: this.windResponse },
      innerGlow: this.glowUniforms && { strength: this.glowUniforms, crown: this.data.crown },
      // A Dressed Variant's Climber is baked in at the Climber Growth of the bake (ADR 0032).
      climber: this.climber && { definition: this.climber.definition, data: this.climber.data, growth: () => this.forest.climberGrowth },
    });
    levels.setLevel(DetailLevel.Impostor, [this.impostor.part]);
    this.forest.addShaderHookTargets([impostorHookTarget(this.impostor.part.material as MeshStandardNodeMaterial)]);

    // Every level draws only its share of a tree in a cross-fade.
    for (const material of [this.barkMaterial, this.leafMaterial, this.fruitMaterial, this.flowerMaterial, ...(this.climber?.materials ?? [])]) {
      if (!material) continue;
      material.maskNode = material.maskNode ? and(material.maskNode as Node<'bool'>, levelVisible()) : levelVisible();
      material.needsUpdate = true;
    }
    this.levels = levels;
    for (const tree of this.plants) this.write(tree);
    levels.count = this.plants.length;
    for (const mesh of this.meshes) mesh.visible = false;
    this.forest.add(...levels.meshes);
  }

  /** @internal Frees the GPU resources. */
  dispose(): void {
    // Detail Levels: the level meshes' geometry, the GPU buffers and compute pass, then the Light vertex data.
    this.levels?.dispose();
    this.levels = null;
    this.impostor?.dispose();
    this.impostor = null;
    for (const source of this.lightSources) source.dispose();
    this.lightSources = [];
    this.disposeMeshes();
    this.woodSource.dispose();
    this.leafSource.dispose();
    this.fruitSource?.dispose();
    this.flowerSource?.dispose();
    this.barkMaterial.dispose();
    this.leafMaterial.dispose();
    this.fruitMaterial?.dispose();
    this.flowerMaterial?.dispose();
    this.climber?.dispose();
  }

  private setCount(): void {
    for (const mesh of this.meshes) mesh.count = this.plants.length;
    if (this.levels) this.levels.count = this.plants.length;
  }

  /**
   * (Re)builds the instanced meshes with room for `capacity` trees. An InstancedMesh cannot grow,
   * so a full Variant gets new meshes (same materials and vertex data) of twice the size.
   */
  private allocate(capacity: number): void {
    const instanceData = new InstancedInterleavedBuffer(new Float32Array(capacity * INSTANCE_STRIDE), INSTANCE_STRIDE, 1);
    instanceData.setUsage(DynamicDrawUsage);
    const matrices = instanceMatrices(new Float32Array(capacity * 16), this.forest.storageMatrices);
    if (this.woodMesh) {
      instanceData.array.set(this.instanceData.array);
      matrices.array.set(this.woodMesh.instanceMatrix.array);
      this.disposeMeshes();
    }
    this.instanceData = instanceData;
    this.levels?.resize(capacity);

    const mesh = (name: string, source: BufferGeometry, material: MeshStandardNodeMaterial) => {
      const geometry = shareGeometry(source);
      for (const [attribute, offset] of Object.entries(INSTANCE_ATTRIBUTES)) {
        geometry.setAttribute(attribute, new InterleavedBufferAttribute(instanceData, 4, offset));
      }
      const instanced = new InstancedMesh(geometry, material, capacity);
      instanced.instanceMatrix = matrices; // every part shares one matrix buffer
      instanced.name = `${name} ${this.index}`;
      instanced.castShadow = true;
      instanced.receiveShadow = true;
      // Drawn by the Detail Level meshes instead once those are on (kept for raycasting and Tree IDs).
      instanced.visible = this.levels === null;
      instanced.onBeforeRender = (renderer, scene, camera) => this.forest.beforeInstancedRender(webgpuRenderer(renderer), scene, camera);
      return instanced;
    };
    this.woodMesh = mesh('forest wood', this.woodSource, this.barkMaterial);
    this.leafMesh = mesh('forest leaves', this.leafSource, this.leafMaterial);
    if (this.fruitSource && this.fruitMaterial) this.fruitMesh = mesh('forest fruit', this.fruitSource, this.fruitMaterial);
    if (this.flowerSource && this.flowerMaterial) this.flowerMesh = mesh('forest flowers', this.flowerSource, this.flowerMaterial);
    if (this.climber) this.climber.instanced = this.climber.parts.map((part) => mesh(part.name, part.source, part.material));
    this.setCount();
    this.forest.add(...this.meshes);
  }

  /**
   * @internal Moves the instance matrices every mesh of this Variant shares into a storage buffer
   * (issue 168). Called once the Forest knows it draws on WebGPU; does nothing if they already are.
   */
  useStorageMatrices(): void {
    const current = this.woodMesh.instanceMatrix;
    if (current instanceof StorageInstancedBufferAttribute) return;
    const matrices = instanceMatrices(current.array as Float32Array, true);
    for (const mesh of this.meshes) mesh.instanceMatrix = matrices;
  }

  private disposeMeshes(): void {
    for (const mesh of this.meshes) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.dispose();
    }
  }
}

/**
 * Many trees of one Tree Definition, drawn from a few shared Variants (one instanced mesh per
 * Variant and material). Each tree's Variant and its small Growth/Season offsets come from a
 * hash of the forest seed and the tree's id (or position), never from its index, so adding or
 * removing trees never changes the others. Growth and Season can be set per tree or for all.
 */
export class Forest extends ShaderHookedGroup {
  readonly isForest = true;
  /** The one Definition every Plant of this Forest grows from: Habit Tree or Shrub (ADR 0032). */
  readonly definition: ForestDefinition;
  /** The forest seed. */
  readonly seed: number;
  readonly variants: readonly ForestVariant[];
  /** Resolves once every texture has loaded (at once without textures); rejects if one fails. */
  readonly ready: Promise<void>;
  private readonly byKey = new Map<string, ForestPlant>();
  private readonly windBinding: WindBinding;
  private readonly climberGrowthUniform: UniformNode<'float', number>;
  private growthValue: number;
  private seasonValue: number;
  private readonly features: LiveMaterialFeatures;
  protected readonly hooks: LiveShaderHooks;
  /** The trunk height of the tallest Variant (the distances of `lod: true`). */
  private readonly tallestTrunk: number;
  /** The Detail Levels; null without lod. */
  private readonly detailLevels: ForestLod | null;
  /** See `storageMatrices`. */
  private matricesInStorage = false;
  /**
   * Resolves once every Impostor is baked (far trees draw Light until then); at once without lod; and
   * on dispose. The backend is only known on the first render (three hands the renderer to the
   * Forest's meshes then, not before), so on WebGPURenderer's WebGL2 fallback, where lod is ignored,
   * it resolves on that first render, not at once.
   */
  readonly lodReady: Promise<void>;

  /**
   * @param prepared @internal The Variants generated already (createForestAsync), in Variant order; absent =
   * generate them now.
   */
  constructor(definition: PlantDefinition, placements: readonly ForestPlacement[] = [], options: ForestOptions = {}, prepared?: readonly PreparedVariant[]) {
    super();
    assertForestDefinition(definition);
    const { count, dressing } = checkedForest(definition, options);
    if (prepared && prepared.length !== count) throw new RangeError(`A Forest of ${count} Variants needs ${count} prepared Variants, got ${prepared.length}`);
    this.name = 'Forest';
    this.definition = definition;
    this.seed = options.seed ?? 0;
    this.windBinding = new WindBinding(options.wind ?? sceneWind);
    this.growthValue = clampGrowth(options.growth ?? 1);
    this.seasonValue = checkedSeason(options.season ?? 0);

    const dressed = dressing ? dressedVariants(this.seed, count, dressing.share) : [];
    this.climberGrowthUniform = uniform(clampGrowth(options.climberGrowth ?? 1));
    const capacity = Math.max(MIN_CAPACITY, 2 ** Math.ceil(Math.log2(Math.max(1, (placements.length / count) * 1.25))));
    this.variants = Array.from(
      { length: count },
      (_, i) =>
        new ForestVariant(
          this,
          definition,
          i,
          variantSeed(this.seed, i),
          this.windBinding,
          capacity,
          options.textures,
          dressed[i] ? dressing : null,
          this.climberGrowthUniform,
          prepared?.[i] ?? null,
        ),
    );
    // Material Features: one set of values for the whole forest; each Variant has its own Crown Volume and
    // baked `aOcclusion`. The Crown Volume is in tree space: its normal turns with the instance (uniform
    // scale: rotation only).
    this.features = new LiveMaterialFeatures(
      definition,
      this.variants.map((v): MaterialFeatureTarget => ({
        leaf: v.leafMaterial,
        materials: [v.barkMaterial, v.leafMaterial, v.fruitMaterial, v.flowerMaterial],
        crown: v.data.crown,
        growth: instanceState().growth,
        toObject: (normal) => instanceRotate(normal),
      })),
    );
    this.hooks = new LiveShaderHooks(
      this.variants.flatMap((v) => v.hookTargets()),
      definition.materials.shading,
      options.shaderHooks,
    );
    const textures = this.variants.flatMap((v) => [v.barkMaterial.map, v.barkMaterial.normalMap, v.leafMaterial.map]);
    this.ready = Promise.all(textures.filter((t) => t !== null).map(textureReady)).then(() => undefined);
    this.ready.catch(() => {}); // only reported to whoever awaits it

    this.tallestTrunk = Math.max(...this.variants.map((v) => trunkHeight(v.data.skeleton)));
    const lod = this.resolveLod(options.lod);
    this.detailLevels = lod
      ? new ForestLod(lod, { object: this, variants: this.variants, texturesReady: this.ready, features: this.features.nodes, climberGrowth: () => this.climberGrowth })
      : null;
    this.lodReady = this.detailLevels?.ready ?? Promise.resolve();

    for (const placement of placements) this.addPlant(placement);
  }

  /**
   * The Detail Level settings (a copy), null without lod. Setting `light`, `impostor`, `fade`,
   * `camera` or `cull` (the others kept) only writes uniforms: no rebuild, no recompile. Throws a RangeError for
   * invalid values (keeping the old ones), and on a forest without lod (switching it on needs a new Forest).
   */
  get lod(): ForestLodSettings | null {
    return this.detailLevels?.values ?? null;
  }

  set lod(value: ForestLodUpdate) {
    if (!this.detailLevels) throw new Error('This Forest has no Detail Levels: pass `lod` to createForest (switching them on needs a new Forest)');
    this.detailLevels.update(value);
  }

  /**
   * @internal The settings `lod` gives this Forest, every default filled in (`lod: true`: the distances
   * from its tallest Variant's trunk height), or null when it is missing or false. Throws a RangeError
   * for invalid settings.
   */
  resolveLod(lod: boolean | ForestLodOptions | undefined): ForestLodSettings | null {
    return resolveForestLod(lod, this.tallestTrunk);
  }

  /** @internal The live Detail Level settings as uniforms (null without lod), for the GPU level selection. */
  get lodUniforms(): DetailLevelUniforms | null {
    return this.detailLevels?.uniforms ?? null;
  }

  /** @internal Whether Detail Levels are drawn: lod is set and the first render was on WebGPU (not the WebGL2 fallback). */
  get lodActive(): boolean {
    return this.detailLevels?.active ?? false;
  }

  /**
   * @internal Whether the Variants keep their instance matrices in a storage buffer: true once a render
   * on WebGPU was seen (issue 168), false before and on WebGPURenderer's WebGL2 fallback.
   */
  get storageMatrices(): boolean {
    return this.matricesInStorage;
  }

  /**
   * @internal Called before each instanced mesh is drawn. On the first render on WebGPU, moves the
   * Variants' instance matrices into storage buffers; on the first render of a lod Forest, finds the
   * backend for the Detail Levels (see `ForestLod`).
   */
  beforeInstancedRender(renderer: Renderer, scene: Scene | null = null, camera: Camera | null = null): void {
    this.moveMatrices(renderer);
    this.detailLevels?.detect(renderer, scene, camera);
  }

  /** On WebGPU: moves the Variants' instance matrices into storage buffers (once). */
  private moveMatrices(renderer: Renderer): void {
    if (this.matricesInStorage || !isWebGPUBackend(renderer)) return;
    this.matricesInStorage = true;
    for (const variant of this.variants) variant.useStorageMatrices();
  }

  /**
   * Does the work a Forest otherwise does in and right after its first render, before it and spread over frames:
   * with `lod`, builds the Detail Level meshes and bakes the Impostors, one Variant per frame. Resolves once the
   * textures have loaded and the Impostors are baked (as `ready` and `lodReady`), or on dispose. Call it before
   * the first render, on an initialized renderer (`await renderer.init()`); then warm the shaders with
   * `renderer.compileAsync` for a first frame without a stall. Optional, and safe to call twice.
   * `camera` is the one that will draw the Forest: it picks the first frame's Detail Levels when a shadow map is
   * drawn before the scene.
   */
  async prepare(renderer: Renderer, camera: Camera | null = null): Promise<void> {
    assertWebGPURenderer(renderer);
    if (!(renderer as { initialized?: boolean }).initialized) throw new Error('Forest.prepare needs an initialized renderer: await renderer.init() first');
    this.moveMatrices(renderer);
    await Promise.all([this.ready, this.detailLevels?.prepare(renderer, camera)]);
  }

  /**
   * @internal How many trees each Detail Level drew in the last frame (indexed by DetailLevel; a tree
   * in a cross-fade counts at both levels). All zero until Detail Levels are drawn. Reads the GPU.
   */
  async detailLevelCounts(renderer: Renderer): Promise<number[]> {
    return this.detailLevels ? this.detailLevels.counts(renderer) : [0, 0, 0];
  }

  /**
   * The Wind every tree of this forest sways with. Assigning another Wind only rebinds uniforms:
   * no rebuild, no recompile (except the one-time node-graph rebuild when the Forest first follows a
   * Wind that has had a Wind Burst, see `Wind.burst`).
   */
  get wind(): Wind {
    return this.windBinding.wind;
  }

  set wind(value: Wind) {
    this.windBinding.wind = value;
  }

  /** Every tree, in the order they were added. */
  get plants(): readonly ForestPlant[] {
    return [...this.byKey.values()];
  }

  /** Number of trees. */
  get size(): number {
    return this.byKey.size;
  }

  /** The tree with this key (its id as a string, or `ForestPlant.key`). */
  get(key: string | number): ForestPlant | undefined {
    return this.byKey.get(String(key));
  }

  /**
   * Plants a tree. Throws if a tree with the same id (or, without ids, the same position) exists.
   * It starts at the forest's current Growth and Season.
   */
  addPlant(placement: ForestPlacement): ForestPlant {
    const key = forestPlantKey(placement);
    if (this.byKey.has(key)) {
      throw new Error(
        placement.id !== undefined
          ? `Forest already has a tree with id "${placement.id}"`
          : `Forest already has a tree at position ${key.slice(1)} (mm); give the trees an id to place them on the same spot`,
      );
    }
    const traits = forestPlantTraits(this.seed, key, this.variants.length, this.definition.variation);
    const frozen = {
      ...placement,
      position: placementPosition(placement),
      rotation: Array.isArray(placement.rotation) ? [...(placement.rotation as number[])] : placement.rotation,
    } as ForestPlacement;
    const tree = new ForestPlant(key, Object.freeze(frozen), traits, { growth: this.growthValue, season: this.seasonValue }, (t) =>
      this.variants[t.variant]!.write(t),
    );
    this.byKey.set(key, tree);
    this.variants[tree.variant]!.add(tree);
    return tree;
  }

  /** Cuts a tree (by key or object). Returns false if it is not in this forest. Other trees keep their look. */
  removePlant(tree: ForestPlant | string | number): boolean {
    const found = typeof tree === 'object' ? this.byKey.get(tree.key) : this.get(tree);
    if (!found || (typeof tree === 'object' && found !== tree)) return false;
    this.byKey.delete(found.key);
    this.variants[found.variant]!.remove(found);
    return true;
  }

  /** The tree drawn by instance `instanceId` of a Variant mesh, e.g. from a raycast intersection. */
  plantAt(intersection: { object: unknown; instanceId?: number }): ForestPlant | undefined {
    const variant = this.variants.find((v) => v.meshes.includes(intersection.object as InstancedMesh<BufferGeometry, MeshStandardNodeMaterial>));
    return variant && intersection.instanceId !== undefined ? variant.plants[intersection.instanceId] : undefined;
  }

  /** What the GPU draws a tree with: its Growth and Season after its offsets, and its Wind phase. */
  instanceState(tree: ForestPlant | string | number): ForestInstanceState {
    const found = typeof tree === 'object' ? tree : this.get(tree);
    if (!found || found.slot < 0) throw new Error(`No tree "${String(typeof tree === 'object' ? tree.key : tree)}" in this Forest`);
    return this.variants[found.variant]!.state(found);
  }

  /** Growth of the whole forest: setting it sets every tree's Growth (and that of trees planted later). */
  get growth(): number {
    return this.growthValue;
  }

  set growth(value: number) {
    this.growthValue = clampGrowth(value);
    for (const tree of this.byKey.values()) tree.growth = this.growthValue;
  }

  /**
   * The Forest-wide Climber Growth, 0..1 (clamped; ADR 0032): every Dressed Variant's Climber grows at each
   * Plant's Growth times this, so ivy can creep over a grown Forest. Only writes a uniform.
   */
  get climberGrowth(): number {
    return this.climberGrowthUniform.value;
  }

  set climberGrowth(value: number) {
    const growth = clampGrowth(value);
    if (growth === this.climberGrowthUniform.value) return;
    this.climberGrowthUniform.value = growth;
    this.detailLevels?.climberGrowthChanged();
  }

  /** Season of the whole forest: setting it sets every tree's Season (and that of trees planted later). */
  get season(): number {
    return this.seasonValue;
  }

  set season(value: number) {
    this.seasonValue = checkedSeason(value);
    for (const tree of this.byKey.values()) tree.season = this.seasonValue;
  }

  /** @internal Materials made later (the Impostor cards) that the hooks shade too. */
  addShaderHookTargets(targets: readonly ShaderHookTarget[]): void {
    this.hooks.addTargets(targets);
  }

  /**
   * Crown Normals amount (0..1), from the Definition's `materials.leaf.crownNormals`; null when it is off.
   * Setting it (clamped to 0..1) only writes a uniform: no regeneration, no recompile. Throws on a
   * forest without Crown Normals (switching the feature on needs a new forest).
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
   * regeneration, no recompile. Throws on a forest without Leaf Translucency.
   */
  get translucency(): TranslucencyDefinition | null {
    return this.features.translucency;
  }

  set translucency(value: Partial<TranslucencyDefinition>) {
    this.features.translucency = value;
  }

  /**
   * The Material Features this forest shows, with their current (possibly live-tuned) values: the
   * Definition's (see `materialFeaturesOf`), except that Crown Normals at 0 count as off.
   */
  get materialFeatures(): MaterialFeatures {
    return this.features.values;
  }

  /**
   * Structural Occlusion strength (0..1) of every tree, from the Definition's `materials.occlusion`; null
   * when it has none. Setting it (clamped to 0..1) only writes a uniform. Throws without Structural Occlusion.
   */
  get occlusionStrength(): number | null {
    return this.features.occlusionStrength;
  }

  set occlusionStrength(value: number) {
    this.features.occlusionStrength = value;
  }

  /** Frees every Variant's geometries, materials and instance buffers, and removes the forest from its parent. */
  override dispose(): void {
    this.hooks.dispose();
    this.detailLevels?.dispose(); // nothing left to wait for
    for (const variant of this.variants) variant.dispose();
    this.byKey.clear();
    this.removeFromParent();
    super.dispose();
  }
}

/** Whether `renderer` draws with its WebGPU backend (not the WebGL2 fallback). */
function isWebGPUBackend(renderer: Renderer): boolean {
  return (renderer.backend as { isWebGPUBackend?: boolean } | undefined)?.isWebGPUBackend === true;
}

/**
 * The instance matrices every mesh of a Variant shares (issue 168). three.js reads a plain
 * InstancedBufferAttribute from a uniform buffer up to 1,024 matrices (64 KiB) and as four extra vertex
 * attributes above that, which pushes leaves with Material Features past WebGPU's 16 vertex inputs.
 * A StorageInstancedBufferAttribute is read from a storage buffer instead: no vertex inputs, no count
 * limit. Only on WebGPU: on the WebGL2 fallback three turns a storage matrix into vertex attributes at
 * any count, so it keeps the plain attribute.
 */
function instanceMatrices(array: Float32Array, storage: boolean): InstancedBufferAttribute {
  const matrices = storage ? new StorageInstancedBufferAttribute(array, 16) : new InstancedBufferAttribute(array, 16);
  matrices.setUsage(DynamicDrawUsage);
  return matrices;
}
