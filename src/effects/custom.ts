import type { Node } from 'three/webgpu';
import type { LivePlantEffect } from './live';
import type { PlantEffectInput } from './mask';
import type { PlantEffectsChannels } from './pass';
import type { PlantEffectsSettings } from './suggested';

/** A built-in Tree Effect, by its key in {@link PlantEffectsSettings}. */
export type PlantEffectName = keyof PlantEffectsSettings;

/** The order the built-in Tree Effects run in (the Highlight last of them, on top). */
export const PLANT_EFFECT_ORDER: readonly PlantEffectName[] = ['grade', 'glow', 'innerLines', 'outline', 'highlight'];

/** Where a custom Tree Effect runs: right before a built-in Tree Effect, or `'end'`: after all of them. */
export type PlantEffectPlace = PlantEffectName | 'end';

/**
 * A Tree Effect written by the app, for `PlantEffects.addEffect()`. It is built the way the built-in
 * ones are: on the colour so far and the tree mask, returning its colour node and an `update()`
 * that changes its uniforms live (no new graph, no recompile).
 */
export interface CustomPlantEffect<Options = undefined> {
  /**
   * Runs right before this built-in Tree Effect, whether that one is on or not, or with `'end'` after
   * every built-in Tree Effect, the Highlight too (in the Scene Pipeline still before the Scene
   * Effects); custom effects at the same place run in the order they were added. Default
   * `'highlight'`: after every other built-in effect, and under the Highlight.
   */
  before?: PlantEffectPlace;
  /**
   * The optional channels the effect reads (`plantId`, `normal`): the scene pass adds them (ADR 0009)
   * and they are in the effect's input. Undeclared channels are never in its input, even when a
   * built-in effect has them on. Default: none (colour, tree mask, depth and camera only).
   */
  channels?: PlantEffectsChannels;
  /**
   * Builds the effect. `input.color` is the colour so far (the scene colour, or the result of the
   * effects before this one); `input.mask` is the tree mask: r = any tree, g = leaves only,
   * b = selected trees. Called again with the latest options whenever the graph is rebuilt.
   */
  build(input: PlantEffectInput, options: Options): LivePlantEffect<Options>;
}

/** The options argument of `addEffect`: optional when the effect's options may be `undefined`. */
export type CustomPlantEffectOptions<Options> = undefined extends Options ? [options?: Options] : [options: Options];

interface Entry {
  effect: CustomPlantEffect<unknown>;
  options: unknown;
  id: number;
  live: LivePlantEffect<unknown> | null;
}

let nextId = 1;

/**
 * Internal: the custom Tree Effects of a pipeline (`PlantEffects`, the Scene Pipeline) with their
 * latest options. It decides their part of the graph's shape and of the scene pass's channels, and
 * builds them into a graph at their places.
 */
export class CustomPlantEffectList {
  private entries: Entry[] = [];

  /** The custom effects, in the order they were added. */
  get effects(): readonly CustomPlantEffect<never>[] {
    return this.entries.map((entry) => entry.effect as CustomPlantEffect<never>);
  }

  add<Options>(effect: CustomPlantEffect<Options>, options: Options): void {
    if (this.find(effect)) throw new Error('This custom Tree Effect is already added; use updateEffect() to change its options');
    this.entries.push({ effect: effect as CustomPlantEffect<unknown>, options, id: nextId++, live: null });
  }

  /** Stores the options (used on rebuilds) and sets them on the built effect. */
  update<Options>(effect: CustomPlantEffect<Options>, options: Options): void {
    const entry = this.find(effect);
    if (!entry) throw new Error('This custom Tree Effect is not added; add it with addEffect() first');
    entry.options = options;
    entry.live?.update(options);
  }

  /** Whether the effect was there. */
  remove(effect: CustomPlantEffect<never>): boolean {
    const entry = this.find(effect);
    if (entry) this.entries.splice(this.entries.indexOf(entry), 1);
    return !!entry;
  }

  /** The channels the custom effects declare. */
  channels(): PlantEffectsChannels {
    return {
      plantId: this.entries.some((entry) => entry.effect.channels?.plantId === true),
      normal: this.entries.some((entry) => entry.effect.channels?.normal === true),
    };
  }

  /** Their part of a graph's shape: which effects, in which order and at which places. */
  shape(): string {
    return this.entries.map((entry) => `${entry.id}@${placeOf(entry.effect)}`).join();
  }

  /** Builds the custom effects placed before `name` (or at the `'end'`) onto `input.color` and returns the resulting colour. */
  buildBefore(name: PlantEffectPlace, input: PlantEffectInput): Node<'vec4'> {
    let color = input.color;
    for (const entry of this.entries) {
      if (placeOf(entry.effect) !== name) continue;
      entry.live = entry.effect.build(inputFor(entry.effect, { ...input, color }), entry.options);
      color = entry.live.node;
    }
    return color;
  }

  private find(effect: CustomPlantEffect<never>): Entry | undefined {
    return this.entries.find((entry) => entry.effect === effect);
  }
}

function placeOf(effect: CustomPlantEffect<never>): PlantEffectPlace {
  return effect.before ?? 'highlight';
}

/** The input an effect may read: colour, mask, depth and camera, and only the channels it declares. */
function inputFor(effect: CustomPlantEffect<never>, input: PlantEffectInput): PlantEffectInput {
  const { plantId, normal, normalEncoding, ...always } = input;
  delete always.plantPart; // the part channel is for picking, not for effects
  return {
    ...always,
    ...(effect.channels?.plantId && plantId && { plantId }),
    ...(effect.channels?.normal && normal && { normal, normalEncoding }),
  };
}
