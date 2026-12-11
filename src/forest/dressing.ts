// Dressed Variants (ADR 0032): a Forest's Variants carrying a Climber, routed once on the Variant's own
// tree and drawn instanced with it.
import type { BufferGeometry, InstancedMesh, MeshStandardNodeMaterial, Node } from 'three/webgpu';
import { positionGeometry, varying, vec3 } from 'three/tsl';
import { DefinitionError, parseDefinition, type BranchingDefinition, type ClimberDefinition, type DefinitionPatch, type PlantDefinition, type PlantDefinitionInput } from '../definition';
import { CLIMBER_MODES, generateDressedClimber, lightDefinition, type ClimberMode, type ClimberSkeleton, type GeometryBuffers, type PlantData } from '../generator';
import { createBarkMaterial, createFlowerMaterial, createFruitMaterial, createLeafMaterial } from '../materials';
import { youngLeafColor } from '../materials/young-leaves';
import { partHookTarget, type ShaderHookTarget } from '../materials/shader-hooks';
import { hashCombine, seedRandom, seedToUint32 } from '../random';
import { applySeasonToLeafMaterial, createFlowerSeasonNodes, createFruitSeasonNodes, createSeasonNodes, definitionForSeed } from '../season';
import type { TextureOptions } from '../textures';
import { WindResponse, type WindSource } from '../wind';
import { interleavedGeometry } from './geometry';
import { forestClimberPosition, instancePlantBase, instanceRotate, instanceState } from './nodes';
import { variantHost } from './variant-host';

/** How a Forest is dressed with a Climber (ADR 0032), see `ForestOptions.dress`. */
export interface ForestDressing {
  /**
   * The Climber Species (a Plant Definition of Habit Climber) the Dressed Variants carry. Dressed Variants
   * draw with the Forest's hooks; give the Climber the Forest's Style (`style.apply`) so they match.
   */
  climber: PlantDefinitionInput | PlantDefinition;
  /** The share of the Variants dressed, 0..1 (rounded to whole Variants, picked by the forest seed). Default 0.5. */
  share?: number;
  /** A Reach limit for every Dressed Variant's Climber, metres (as `createPlant`'s `reach`). */
  reach?: number;
  /** The Climber Mode of every Dressed Variant's Climber (as `createPlant`'s `mode`). Default `auto`. */
  mode?: ClimberMode;
}

/** The checked dressing of a Forest: the parsed Climber Definition and the options. */
export interface Dressing {
  climber: ClimberDefinition;
  share: number;
  reach?: number;
  mode?: ClimberMode;
}

/** Checks a Forest's `dress` option and parses its Climber. Throws DefinitionError / RangeError. */
export function checkedDressing(dress: ForestDressing | undefined): Dressing | null {
  if (!dress) return null;
  const climber = parseDefinition(dress.climber) as PlantDefinition;
  if (climber.habit !== 'climber') throw new DefinitionError('habit', `must be "climber" to dress a Forest, got "${climber.habit}"`);
  const share = dress.share ?? 0.5;
  if (!(share >= 0 && share <= 1)) throw new RangeError(`A Forest's dress.share must be within 0..1, got ${share}`);
  if (dress.reach !== undefined && !(dress.reach > 0)) throw new RangeError(`A Climber's reach must be a number > 0, got ${dress.reach}`);
  if (dress.mode !== undefined && !CLIMBER_MODES.includes(dress.mode)) throw new RangeError(`A Climber Mode must be one of ${CLIMBER_MODES.join(', ')}, got ${String(dress.mode)}`);
  return { climber, share, reach: dress.reach, mode: dress.mode };
}

/**
 * Which of `count` Variants are dressed for a `share`: round(share × count) of them, the ones the forest
 * seed ranks first (a hash per Variant index), so the same seed always dresses the same Variants.
 */
export function dressedVariants(forestSeed: number, count: number, share: number): boolean[] {
  const ranked = Array.from({ length: count }, (_, i) => i).sort((a, b) => seedRandom(forestSeed, `dress/${a}`) - seedRandom(forestSeed, `dress/${b}`));
  const dressed = new Set(ranked.slice(0, Math.round(share * count)));
  return ranked.map((_, i) => dressed.has(i));
}

/** The Seed of a Dressed Variant's Climber: from the Variant's Seed. */
export function climberSeed(variantSeed: number): number {
  return hashCombine(seedToUint32(variantSeed), 0xc11b3e);
}

/** A Dressed Variant's Climber as routed on its Variant: its Full data and how to make its Light data. */
export type DressedClimber = ReturnType<typeof generateDressedClimber>;

/** Routes a Dressed Variant's Climber once over the Variant's Full `wood`, in Variant space (from its base). */
export function routeDressedClimber(dressing: Pick<Dressing, 'climber' | 'reach' | 'mode'>, variantSeed: number, wood: GeometryBuffers): DressedClimber {
  return generateDressedClimber(dressing.climber, climberSeed(variantSeed), { host: variantHost(wood), reach: dressing.reach, mode: dressing.mode });
}

/** How many branch levels a Variant's Light level keeps (its Light Definition's), for its Climber's Light level. */
export function keptBranchLevels(look: BranchingDefinition, override?: DefinitionPatch): number {
  const kept = lightDefinition(look, override);
  return kept.habit === 'tree' ? kept.tree.branches.length : kept.shrub.branches.length;
}

/** `climber` with its Light level for `keptLevels` made now, so drawing Detail Levels later only reads it. */
export function withLightLevel(climber: DressedClimber, keptLevels: number): DressedClimber {
  const light = climber.light(keptLevels);
  return { full: climber.full, light: (levels) => (levels === keptLevels ? light : climber.light(levels)) };
}

const PART_ORDER = ['bark', 'leaves', 'fruit', 'flowers'] as const;

/** One mesh of a Dressed Variant's Climber, before it is instanced. */
export interface ClimberPartSource {
  name: string;
  part: 'bark' | 'leaves' | 'fruit' | 'flowers';
  source: BufferGeometry;
  material: MeshStandardNodeMaterial;
}

/** What a Dressed Variant's Climber needs from its Variant. */
export interface ClimberHost {
  /** The Variant's index (mesh names). */
  index: number;
  /** The Variant's Seed (the Climber's Seed comes from it). */
  seed: number;
  /** The Variant's Full wood: the Climber's Host. */
  wood: GeometryBuffers;
  /** The Variant tree's response to the Wind. */
  windResponse: WindResponse;
  /** The Forest's Wind. */
  wind: WindSource;
  /** The Forest's Climber Growth uniform. */
  climberGrowth: Node<'float'>;
  /** Room for Wind sway in the bounds (as the Variant's). */
  boundsMargin: number;
  textures?: TextureOptions;
  /** The Climber routed already (createForestAsync); absent = route it now. */
  routed?: DressedClimber;
}

/**
 * The Climber of a Dressed Variant (ADR 0032): routed once over the Variant's own tree, in Variant-local
 * space, from the Variant's base (no Host Watch, no Worker), riding the tree (ADR 0025). It is drawn with
 * every Plant of the Variant, as instanced meshes on the Variant's instance data: it grows with each Plant's
 * Growth times the Forest's Climber Growth, sways with each Plant's Wind phase and follows its Season (its
 * look from its own Season Profile). Riders share their Host's Plant ID.
 */
export class VariantClimber {
  /** The Climber's Seed. */
  readonly seed: number;
  /** The Climber Definition, with the Leaf Palette its Seed picked. */
  readonly definition: ClimberDefinition;
  /** The Climber as routed on the Variant (pure data, Variant space). */
  readonly data: PlantData<ClimberSkeleton>;
  /** The Climber's own response to the Wind (its free parts' sway). */
  readonly windResponse: WindResponse;
  readonly barkMaterial: MeshStandardNodeMaterial;
  readonly leafMaterial: MeshStandardNodeMaterial;
  /** null when the Climber has no Fruit. */
  readonly fruitMaterial: MeshStandardNodeMaterial | null;
  /** null when the Climber has no Flowers. */
  readonly flowerMaterial: MeshStandardNodeMaterial | null;
  /** The Climber's parts as the Variant instances them (wood and leaves, then Fruit and Flowers when it has them). */
  readonly parts: readonly ClimberPartSource[];
  /** Makes the Light level's data (ADR 0032) for a Variant Light level keeping `keptLevels` branch levels. */
  private readonly lightLevel: (keptLevels: number) => PlantData<ClimberSkeleton>;
  /** Vertex data of the Light level (empty until Detail Levels are drawn). */
  private lightSources: BufferGeometry[] = [];
  /** @internal The instanced meshes of `parts` (set by the Variant on each allocation). */
  instanced: InstancedMesh<BufferGeometry, MeshStandardNodeMaterial>[] = [];

  constructor(
    definition: ClimberDefinition,
    dressing: Pick<Dressing, 'reach' | 'mode'>,
    private readonly host: ClimberHost,
  ) {
    this.seed = climberSeed(host.seed);
    const look = (this.definition = definitionForSeed(definition, this.seed) as ClimberDefinition);
    const levels = host.routed ?? routeDressedClimber({ climber: definition, reach: dressing.reach, mode: dressing.mode }, host.seed, host.wood);
    this.data = levels.full;
    this.lightLevel = levels.light;
    this.windResponse = new WindResponse(definition.wind, { height: this.data.windHeight, phase: 0 });
    const { growth, season } = instanceState();
    const effective = growth.mul(host.climberGrowth);
    const part = (buffers: GeometryBuffers, base?: Node<'vec3'>, pendulum?: boolean) =>
      forestClimberPosition(host.wind, { tree: host.windResponse, own: this.windResponse, climberGrowth: host.climberGrowth, rides: 'aHostGrowth' in buffers.attributes, base, pendulum });

    this.barkMaterial = createBarkMaterial(look, host.textures, effective);
    this.barkMaterial.positionNode = part(this.data.wood);
    this.leafMaterial = createLeafMaterial(look, host.textures, { toObject: (normal) => instanceRotate(normal) });
    this.leafMaterial.positionNode = part(this.data.leaves);
    const leafSeason = createSeasonNodes(look.season, season);
    // The newest leaves are young-green just behind each tip (ADR 0029).
    leafSeason.color = youngLeafColor(leafSeason.color, effective);
    applySeasonToLeafMaterial(this.leafMaterial, leafSeason);
    const source = (buffers: GeometryBuffers) => interleavedGeometry(buffers, host.boundsMargin);
    const parts: ClimberPartSource[] = [
      { name: 'forest strands', part: 'bark', source: source(this.data.wood), material: this.barkMaterial },
      { name: 'forest climber leaves', part: 'leaves', source: source(this.data.leaves), material: this.leafMaterial },
    ];
    if (this.data.fruit.indices.length > 0) {
      const fruitSeason = createFruitSeasonNodes(look.season, season, positionGeometry);
      this.fruitMaterial = createFruitMaterial(look);
      this.fruitMaterial.colorNode = fruitSeason.color;
      this.fruitMaterial.positionNode = part(this.data.fruit, fruitSeason.position);
      parts.push({ name: 'forest climber fruit', part: 'fruit', source: source(this.data.fruit), material: this.fruitMaterial });
    } else {
      this.fruitMaterial = null;
    }
    if (this.data.flowers.indices.length > 0) {
      const flowerSeason = createFlowerSeasonNodes(look.season, season, positionGeometry);
      this.flowerMaterial = createFlowerMaterial(look);
      this.flowerMaterial.colorNode = flowerSeason.color;
      this.flowerMaterial.positionNode = part(this.data.flowers, flowerSeason.position, look.flowers?.type === 'raceme');
      parts.push({ name: 'forest climber flowers', part: 'flowers', source: source(this.data.flowers), material: this.flowerMaterial });
    } else {
      this.flowerMaterial = null;
    }
    this.parts = parts;
  }

  /** The instanced meshes the Variant draws this Climber with: strands, leaves and (when it has them) Fruit and Flowers. */
  get meshes(): InstancedMesh<BufferGeometry, MeshStandardNodeMaterial>[] {
    return this.instanced;
  }

  /** The Climber's materials. */
  get materials(): MeshStandardNodeMaterial[] {
    return this.parts.map((p) => p.material);
  }

  /**
   * @internal What the Forest's hooks shade on this Climber (ADR 0036): `habit` 'climber', each Plant's
   * Season, the Climber's effective Growth (the Plant's × the Forest's Climber Growth) and its Rooting Point.
   */
  hookTargets(): ShaderHookTarget[] {
    const { season, growth, scale } = instanceState();
    const rooting = vec3(...this.data.skeleton.rootingPoint);
    const inputs = () => ({
      habit: 'climber' as const,
      season: varying(season) as Node<'float'>,
      growth: varying(growth.mul(this.host.climberGrowth)) as Node<'float'>,
      plantBase: instancePlantBase().add(instanceRotate(rooting).mul(scale)),
    });
    return this.parts.map((p) => partHookTarget(p.part, p.material, p.source, inputs()));
  }

  /**
   * @internal The Climber's parts at the Light Detail Level (same materials): the same routing, thinned, and
   * without what clings to wood deeper than `keptLevels` (the Variant's Light level drops it).
   */
  lightParts(keptLevels: number): ClimberPartSource[] {
    const light = this.lightLevel(keptLevels);
    const buffers = [light.wood, light.leaves, light.fruit, light.flowers];
    this.lightSources = this.parts.map((part) => interleavedGeometry(buffers[PART_ORDER.indexOf(part.part)]!, this.host.boundsMargin));
    return this.parts.map((part, i) => ({ ...part, source: this.lightSources[i]! }));
  }

  /** Frees the vertex data and materials (the instanced meshes belong to the Variant). */
  dispose(): void {
    for (const source of this.lightSources) source.dispose();
    for (const { source, material } of this.parts) {
      source.dispose();
      material.dispose();
    }
  }
}
