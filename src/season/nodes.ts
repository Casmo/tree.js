import { Color, type Node as FloatNode, type NodeMaterial, type UniformNode } from 'three/webgpu';
import { attribute, float, fract, mix, positionLocal, select, uniform, varying, vec4 } from 'three/tsl';
import type { Keyframe, SeasonProfileDefinition } from '../definition';
import { flowerTracks, fruitTracks, KEYFRAME_EPSILON } from './profile';

/** A float uniform (`.value` is the Season). */
export type SeasonUniform = UniformNode<'float', number>;

// TSL node types are loosely typed in @types/three; keep our own alias.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Node = any;

/**
 * Unrolls a keyframe track into a chain of mixes over uniforms (one per segment). Same maths
 * as `sampleTrack` in `./profile.ts`. Key times and values are uniforms, so editing a value
 * never recompiles; only a different key count does.
 */
function keyframeNode<V>(s: Node, track: readonly Keyframe<V>[], toUniform: (v: V) => Node): Node {
  return keyframeSampler(track, toUniform)(s);
}

/** As `keyframeNode`, with the uniforms made once: the returned function samples the track at any Season node. */
function keyframeSampler<V>(track: readonly Keyframe<V>[], toUniform: (v: V) => Node): (s: Node) => Node {
  const ts: Node[] = track.map((k) => uniform(k.t));
  const vs: Node[] = track.map((k) => toUniform(k.value));
  return (s) => {
    let out: Node = vs[0];
    for (let i = 0; i < track.length - 1; i++) {
      const f = s.sub(ts[i]).div(ts[i + 1]!.sub(ts[i]).max(KEYFRAME_EPSILON)).clamp(0, 1);
      out = mix(out, vs[i + 1], f);
    }
    return out;
  };
}

/** One leaf at one Season (TSL): see {@link leafSeasonNode}. */
export interface LeafSeasonNode {
  /** Leaf colour (vec3, linear) at the leaf's shifted Season. */
  color: Node;
  /** True while the leaf is shown (coverage above its rank). */
  shown: Node;
}

/**
 * The TSL twin of `leafSeason` for a Season Profile: returns a function that evaluates one leaf from
 * a Season node and its Season timing (vec3: shift, coverage rank, flower rank, as `aSeason`). The
 * Profile's uniforms are made once, so it can be called for many leaves (an Impostor's frames).
 */
export function leafSeasonNode(profile: SeasonProfileDefinition): (season: FloatNode<'float'>, part: Node) => LeafSeasonNode {
  const leafColor = keyframeSampler(profile.leafColor, (v) => uniform(new Color(v)));
  const coverage = keyframeSampler(profile.leafCoverage, (v) => uniform(v));
  return (season, part) => {
    const s = shiftedSeason(season, part);
    return { color: leafColor(s), shown: coverage(s).greaterThan(part.y) };
  };
}

/** A leaf's flower tint at one Season (TSL): see {@link leafFlowerNode}. */
export interface LeafFlowerNode {
  /** Flower colour (vec3, linear) at the leaf's shifted Season. */
  color: Node;
  /** True while the flower amount is above the leaf's flower rank: a far Plant shows the flower colour there. */
  open: Node;
}

/**
 * The Impostor's flower tint (ADR 0026): returns a function that evaluates, for one leaf texel's Season timing
 * (vec3: shift, coverage rank, flower rank, as `aSeason`), whether its Flowers are open (the flower amount is
 * above its flower rank, so a far Plant takes its flower colour in rank order as its Flowers open) and the
 * flower colour. The Profile's uniforms are made once.
 */
export function leafFlowerNode(profile: SeasonProfileDefinition): (season: FloatNode<'float'>, part: Node) => LeafFlowerNode {
  const tracks = flowerTracks(profile);
  const amount = keyframeSampler(tracks.flowers, (v) => uniform(v));
  const color = keyframeSampler(tracks.flowerColor, (v) => uniform(new Color(v)));
  return (season, part) => {
    const s = shiftedSeason(season, part);
    return { color: color(s), open: amount(s).greaterThan(part.z) };
  };
}

/**
 * The Season Profile's leaf colour (vec3, linear) at a Season node, for the whole tree (no per-leaf timing
 * shift): what the `enchanted` bark veins glow in.
 */
export function seasonLeafColorNode(profile: Pick<SeasonProfileDefinition, 'leafColor'>, season: FloatNode<'float'>): Node {
  return keyframeNode(season, profile.leafColor, (v) => uniform(new Color(v)));
}

/** The Season nodes of one tree's leaves; `S` is the Season input node (a uniform by default). */
export interface SeasonNodes<S extends FloatNode<'float'> = SeasonUniform> {
  /** Season 0..1 (first day of spring .. last day of winter). For a uniform: write `.value`; nothing recompiles. */
  season: S;
  /** Leaf colour (vec3, linear) at this leaf's shifted Season. */
  color: Node;
  /** True while the leaf is shown (coverage above its rank). For `maskNode`. */
  visible: Node;
}

/**
 * Builds the TSL nodes that evaluate a Season Profile per leaf, from the `aSeason` vertex
 * attribute (Seed timing shift, coverage rank, flower rank). The TSL twin of `leafSeason`.
 * Evaluated in the vertex stage (constant per leaf) and passed on as varyings.
 *
 * `season` is the Season input: a new uniform by default, or any float node (a Forest passes its
 * per-instance Season attribute).
 */
export function createSeasonNodes(profile: SeasonProfileDefinition): SeasonNodes;
export function createSeasonNodes<S extends FloatNode<'float'>>(profile: SeasonProfileDefinition, season: S): SeasonNodes<S>;
export function createSeasonNodes(profile: SeasonProfileDefinition, season: FloatNode<'float'> = uniform(0)): SeasonNodes<FloatNode<'float'>> {
  const { color, shown } = leafSeasonNode(profile)(season, attribute('aSeason', 'vec3'));
  return {
    season,
    color: varying(color),
    visible: varying(select(shown, float(1), float(0))).greaterThan(0.5),
  };
}

/** The part's own Season: the Season input plus the `aSeason.x` timing shift, wrapped around the year (as `wrapSeason`). */
function shiftedSeason(season: Node, aSeason: Node): Node {
  const shifted = season.add(aSeason.x);
  return select(shifted.greaterThan(1).or(shifted.lessThan(0)), fract(shifted), shifted);
}

/** The Season nodes of one tree's Fruit (or Flowers). */
export interface FruitSeasonNodes {
  /** Fruit colour (vec3, linear) at this Fruit's shifted Season. */
  color: Node;
  /** Size of the Fruit (0 = not set or dropped .. 1 = full size). */
  scale: Node;
  /** The vertex position (default `positionLocal`) scaled about the Fruit's attachment point (`aOrigin`) by `scale`. */
  position: Node;
}

/** The Season nodes of one Plant's Flowers: as Fruit's, from the flower tracks. */
export type FlowerSeasonNodes = FruitSeasonNodes;

/**
 * Builds the TSL nodes that evaluate the Season Profile's Fruit tracks per Fruit, from the fruit
 * mesh's `aSeason` (timing shift, Fruit rank). The TSL twin of `fruitSeason`: a Fruit shows while
 * the Fruit amount is above its rank and swells with the amount. `season` is the Season input
 * (share the leaves' uniform so one write drives both).
 */
export function createFruitSeasonNodes(
  profile: SeasonProfileDefinition,
  season: FloatNode<'float'>,
  position: Node = positionLocal,
): FruitSeasonNodes {
  const tracks = fruitTracks(profile);
  return solidPartSeasonNodes(tracks.fruit, tracks.fruitColor, season, position);
}

/**
 * Builds the TSL nodes that evaluate the Season Profile's Flower tracks per Flower, from the flowers mesh's
 * `aSeason` (timing shift, Flower rank). The TSL twin of `flowerSeason`: a Flower shows while the flower
 * amount is above its rank (Flowers open and drop in rank order) and opens with the amount. `season` is the
 * Season input (share the leaves' uniform so one write drives both).
 */
export function createFlowerSeasonNodes(
  profile: SeasonProfileDefinition,
  season: FloatNode<'float'>,
  position: Node = positionLocal,
): FlowerSeasonNodes {
  const tracks = flowerTracks(profile);
  return solidPartSeasonNodes(tracks.flowers, tracks.flowerColor, season, position);
}

/** A part shown while its amount track is above its rank (`aSeason.y`), scaled about `aOrigin` by the amount and coloured by its colour track. */
function solidPartSeasonNodes(
  amountTrack: readonly Keyframe<number>[],
  colorTrack: readonly Keyframe<string>[],
  season: FloatNode<'float'>,
  position: Node,
): FruitSeasonNodes {
  const aSeason = attribute('aSeason', 'vec3');
  const origin = attribute('aOrigin', 'vec3');
  const s = shiftedSeason(season, aSeason);
  const amount = keyframeNode(s, amountTrack, (v) => uniform(v));
  const scale = select(amount.greaterThan(aSeason.y), amount, float(0));
  return {
    color: varying(keyframeNode(s, colorTrack, (v) => uniform(new Color(v)))),
    scale,
    position: origin.add(position.sub(origin).mul(scale)),
  };
}

/**
 * Hooks Season into a leaf material: `colorNode` (times the vertex-colour tint, and times the
 * material's existing `colorNode`, such as a leaf card texture with alpha) and `maskNode`, which
 * also cuts fallen leaves out of the shadow pass.
 */
export function applySeasonToLeafMaterial(material: NodeMaterial, nodes: Pick<SeasonNodes, 'color' | 'visible'>): void {
  material.colorNode = material.colorNode ? vec4(nodes.color, 1).mul(material.colorNode as Node) : nodes.color;
  material.maskNode = nodes.visible;
}
