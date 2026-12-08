import {
  BufferAttribute,
  BufferGeometry,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  Mesh,
  type Material,
  type MeshStandardNodeMaterial,
  type Node,
  type NodeMaterial,
  type UniformNode,
} from 'three/webgpu';
import { uniform } from 'three/tsl';
import { MAX_INNER_GLOW, type InnerGlowDefinition, type LeafPalette, type MaterialFeatures, type TranslucencyDefinition, type PlantDefinition } from '../definition';
import type { ClimberLevels, GeometryBuffers, PlantData, SkeletonOf } from '../generator';
import { clampGrowth, growthOptionsOf, growthPosition } from '../growth';
import { createBarkMaterial, createFlowerMaterial, createFruitMaterial, createLeafMaterial } from '../materials';
import { applyInnerGlow, innerGlowOf, innerGlowUniforms, type InnerGlowUniforms } from '../materials/enchanted';
import { LiveMaterialFeatures } from '../materials/material-features';
import { LiveShaderHooks, partHookTarget, ShaderHookedGroup, type PlantShaderHooks } from '../materials/shader-hooks';
import { assertWebGPURenderer, webgpuRenderer } from '../renderer';
import { applySeasonToLeafMaterial, createFlowerSeasonNodes, createFruitSeasonNodes, createSeasonNodes, definitionForSeed, pickLeafPalette, type SeasonUniform } from '../season';
import { checkedSeason } from '../season/check';
import { textureReady, type TextureOptions } from '../textures';
import { seedRandom } from '../random';
import { applyWind, sceneWind, windOffset, Wind, WindBinding, WindResponse } from '../wind';
import { setWindMotion } from '../wind/motion';
import { StrandDetailLevels, type ClimberLodSettings } from './strand-levels';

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
 * A generated Plant as a three.js object (a tree is a Plant with Habit Tree; there is no separate
 * Tree class). Add it to a scene rendered by `WebGPURenderer`; `isPlant` marks it.
 * `growth`, `season` and the Wind only update uniforms: no regeneration, no recompile.
 */
export class Plant<out D extends PlantDefinition = PlantDefinition> extends ShaderHookedGroup {
  readonly isPlant = true;
  readonly definition: D;
  readonly seed: number;
  /**
   * The Leaf Palette this tree's Seed picked from the Definition's `season.leafPalettes` (its leaf colours
   * across Season and accent); null without Leaf Palettes. See `pickLeafPalette`.
   */
  readonly leafPalette: LeafPalette | null;
  /** The generator output this object was built from (pure data). */
  readonly data: PlantData<SkeletonOf<D>>;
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
  /** This tree's response to the Wind, from `definition.wind`; `windResponse.set(...)` changes it live. */
  readonly windResponse: WindResponse;
  private readonly windBinding: WindBinding;
  private readonly features: LiveMaterialFeatures;
  private readonly glow: InnerGlowUniforms | null;
  protected readonly hooks: LiveShaderHooks;
  private strandLevels: StrandDetailLevels | null = null;

  /**
   * Resolves once every texture of this tree has loaded (at once for a tree without textures);
   * rejects if one fails. Await it before a first render that must show the textures.
   */
  readonly ready: Promise<void>;

  constructor(definition: D, data: PlantData<SkeletonOf<D>>, options: PlantOptions = {}) {
    super();
    this.name = 'Plant';
    this.definition = definition;
    this.seed = data.seed;
    this.data = data;
    this.leafPalette = pickLeafPalette(definition, data.seed);
    // What this Seed's tree is drawn with: the Definition with its picked Leaf Palette's colours.
    const look = definitionForSeed(definition, data.seed);

    this.growthUniform = uniform(clampGrowth(options.growth ?? 1));
    const bark = createBarkMaterial(look, options.textures, this.growthUniform);
    const leaf = createLeafMaterial(look, options.textures);
    // A Climber grows along its Host, never scaled about its Rooting Point (ADR 0029).
    const grows = growthOptionsOf(definition.habit);
    bark.positionNode = growthPosition(this.growthUniform, undefined, grows);
    leaf.positionNode = growthPosition(this.growthUniform, undefined, grows);
    this.wood = plantMesh('wood', toBufferGeometry(data.wood), bark);
    this.leaves = plantMesh('leaves', toBufferGeometry(data.leaves), leaf);
    const textures = [bark.map, bark.normalMap, leaf.map].filter((t) => t !== null);
    this.ready = Promise.all(textures.map(textureReady)).then(() => undefined);
    this.ready.catch(() => {}); // only reported to whoever awaits it
    const fruit = createFruitMaterial(look);
    this.fruit = plantMesh('fruit', toBufferGeometry(data.fruit), fruit);
    const flowers = createFlowerMaterial(look);
    this.flowers = plantMesh('flowers', toBufferGeometry(data.flowers), flowers);
    this.add(this.wood, this.leaves, this.fruit, this.flowers);

    this.windBinding = new WindBinding(options.wind ?? sceneWind);
    this.windResponse = new WindResponse(definition.wind, {
      height: data.windHeight,
      phase: seedRandom(data.seed, 'wind') * Math.PI * 2,
    });
    const offset = windOffset(this.windBinding, this.windResponse);
    applyWind(this.wood.material as NodeMaterial, offset);
    applyWind(this.leaves.material, offset);

    const season = createSeasonNodes(look.season);
    applySeasonToLeafMaterial(this.leaves.material, season);
    this.seasonUniform = season.season;
    // Fruit: Season scales it about its attachment point, then Growth, then Wind (with its twig).
    const fruitSeason = createFruitSeasonNodes(look.season, this.seasonUniform);
    fruit.colorNode = fruitSeason.color;
    fruit.positionNode = growthPosition(this.growthUniform, fruitSeason.position, grows);
    applyWind(fruit, offset);
    // Flowers: as Fruit, from the flower tracks; they ride their twig in the Wind (a raceme also swings).
    const flowerSeason = createFlowerSeasonNodes(look.season, this.seasonUniform);
    flowers.colorNode = flowerSeason.color;
    flowers.positionNode = growthPosition(this.growthUniform, flowerSeason.position, grows);
    const pendulum = definition.flowers?.type === 'raceme';
    const flowerOffset = pendulum ? windOffset(this.windBinding, this.windResponse, { pendulum }) : offset;
    applyWind(flowers, flowerOffset);
    // Wind-aware velocity (ADR 0011): only read by a scene pass with a velocity channel.
    const motionOf = (frame: { pendulum?: boolean }, now: Node<'vec3'>) => ({
      source: this.windBinding,
      offset: now,
      shift: (previous: Node<'float'>) => windOffset(this.windBinding, this.windResponse, { ...frame, time: previous }).sub(now),
    });
    const motion = motionOf({}, offset);
    for (const material of [bark, leaf, fruit]) setWindMotion(material.positionNode as Node, motion);
    setWindMotion(flowers.positionNode as Node, pendulum ? motionOf({ pendulum }, flowerOffset) : motion);
    this.season = options.season ?? 0;
    // Inner Glow (enchanted shading only): pulses with the shared Wind time, out of phase per tree by Seed.
    const glow = innerGlowOf(look);
    this.glow = glow && innerGlowUniforms(glow);
    if (this.glow) {
      applyInnerGlow(this.glow, {
        bark,
        leaf,
        definition: look,
        crown: data.crown,
        growth: this.growthUniform,
        season: this.seasonUniform,
        time: this.windBinding.uniforms.time,
        phase: uniform(seedRandom(data.seed, 'inner-glow') * Math.PI * 2),
      });
    }
    this.features = new LiveMaterialFeatures(definition, [
      { leaf, materials: [bark, leaf, fruit, flowers], crown: data.crown, growth: this.growthUniform },
    ]);
    const inputs = { season: this.seasonUniform, growth: this.growthUniform };
    this.hooks = new LiveShaderHooks(
      [
        partHookTarget('bark', bark, this.wood.geometry, inputs),
        partHookTarget('leaves', leaf, this.leaves.geometry, inputs),
        partHookTarget('fruit', fruit, this.fruit.geometry, inputs),
        partHookTarget('flowers', flowers, this.flowers.geometry, inputs),
      ],
      definition.materials.shading,
      options.shaderHooks,
    );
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
    for (const mesh of Object.values(full)) {
      mesh.onBeforeRender = (renderer, scene, camera) => lod.beforeRender(webgpuRenderer(renderer), scene, camera, mesh);
    }
    this.strandLevels = lod;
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
  }

  /**
   * Season: 0 (first day of spring) .. 1 (last day of winter); sets leaf colour, leaf coverage,
   * Flowers and Fruit (amount, size, colour) from the Definition's Season Profile. Values outside 0..1 wrap around the year.
   * Only updates a uniform, so it is cheap to animate.
   */
  get season(): number {
    return this.seasonUniform.value;
  }

  set season(value: number) {
    this.seasonUniform.value = checkedSeason(value);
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

  /** Frees the GPU resources (geometries and materials) of this tree and removes it from its parent. */
  override dispose(): void {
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
