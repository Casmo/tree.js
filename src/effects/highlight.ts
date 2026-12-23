import { Color, type ColorRepresentation, type Node } from 'three/webgpu';
import { Break, float, Fn, If, Loop, max, mix, select, time, uint, uniform, uniformArray, vec2, vec4 } from 'three/tsl';
import type { ForestPlant } from '../forest';
import type { Plant } from '../plant';
import type { LivePlantEffect } from './live';
import type { PlantEffectInput } from './mask';
import { EIGHT_DIRECTIONS, requireInput, texelAt, plantIdAt } from './screen';
import { plantIdOf } from './plant-id';

/** Highlight settings. */
export interface PlantHighlightOptions {
  /** Colour the highlighted trees are tinted towards (default a warm yellow, '#ffe066'). */
  color?: ColorRepresentation;
  /** How far the trees are tinted towards `color`, 0..1 (default 0.25). */
  tint?: number;
  /** Brightness multiplier of the highlighted trees (default 1.25). */
  brightness?: number;
  /** Colour of the ring just outside the highlighted trees (default '#ffd23f'). */
  outlineColor?: ColorRepresentation;
  /** Width of the ring in pixels (default 2). */
  thickness?: number;
  /** Opacity of the whole Highlight, 0..1 (default 1). */
  strength?: number;
  /**
   * Pulse frequency in Hz: tint and brightness swing between their value and half of it (half the
   * brightening); the ring stays solid. Default 0 = no pulse.
   */
  pulse?: number;
}

/** The most trees highlighted at once; the rest of the list is ignored (with one console warning). */
const MAX_HIGHLIGHTED = 64;

/**
 * The current Tree ID of a highlighted entry, or `undefined` to skip it: a removed or undrawn
 * Forest tree, a Tree that is disposed or in no scene, or anything that is not a Tree or Forest tree.
 */
function idOfHighlighted(entry: Plant | ForestPlant): number | undefined {
  if (!entry || typeof entry !== 'object') return undefined;
  if ('isPlant' in entry) return entry.isPlant && entry.parent !== null ? plantIdOf(entry) : undefined;
  if (!('slot' in entry) || !('owner' in entry)) return undefined;
  return plantIdOf(entry);
}

/**
 * Tree Effect: marks the trees in `highlighted` (Trees and Forest trees; mutable, read every frame)
 * by brightening and tinting their pixels and drawing a ring just outside them, the one Tree Effect
 * that also changes pixels next to a tree. At most 64 trees (the rest is ignored with one warning); removed, disposed
 * and undrawn trees are skipped. Needs the Tree ID input (`plantEffectsPass` with `{ plantId: true }`).
 */
export function plantHighlight(input: PlantEffectInput, highlighted: readonly (Plant | ForestPlant)[], options: PlantHighlightOptions = {}): Node<'vec4'> {
  return livePlantHighlight(input, highlighted, options).node;
}

/** {@link plantHighlight} with its settings as uniforms. */
export function livePlantHighlight(
  input: PlantEffectInput,
  highlighted: readonly (Plant | ForestPlant)[],
  options: PlantHighlightOptions = {},
): LivePlantEffect<PlantHighlightOptions> {
  const plantId = requireInput(
    'plantHighlight',
    input.plantId,
    'plantId',
    'use plantEffectsPass(scene, camera, selection, { plantId: true }), or merge plantIdMRT() into your scene pass and pass its texture node',
  );

  const color = uniform(new Color());
  const outlineColor = uniform(new Color());
  const tint = uniform(0);
  const brightness = uniform(0);
  const thickness = uniform(0);
  const strength = uniform(0);
  const pulse = uniform(0);
  const update = (o: PlantHighlightOptions): void => {
    color.value.set(o.color ?? '#ffe066');
    outlineColor.value.set(o.outlineColor ?? '#ffd23f');
    tint.value = o.tint ?? 0.25;
    brightness.value = o.brightness ?? 1.25;
    thickness.value = o.thickness ?? 2;
    strength.value = o.strength ?? 1;
    pulse.value = o.pulse ?? 0;
  };
  update(options);

  // The IDs of the highlighted trees, refreshed once before every render (by whichever of the two
  // uniforms is updated first; the array is copied to its buffer after its own refresh).
  const count = uniform(0, 'uint');
  const ids = uniformArray(new Array<number>(MAX_HIGHLIGHTED).fill(0), 'uint');
  let refreshed = -1;
  let warned = false;
  const refresh = (renderId: number): void => {
    if (renderId === refreshed) return;
    refreshed = renderId;
    let n = 0;
    const values = ids.array!; // typed as nullable since three r188; an array node always has it
    for (const entry of highlighted) {
      const id = idOfHighlighted(entry);
      if (id === undefined) continue;
      if (n === MAX_HIGHLIGHTED) {
        if (!warned) console.warn(`Highlight: at most ${MAX_HIGHLIGHTED} trees are highlighted at once; the rest are ignored`);
        warned = true;
        break;
      }
      values[n++] = id;
    }
    values.fill(0, n);
    count.value = n;
  };
  count.onRenderUpdate((frame) => {
    refresh(frame.renderId);
    return undefined;
  });
  ids.onRenderUpdate((frame) => refresh(frame.renderId));

  /** 1 where the tree drawn at `offset` px from this pixel is highlighted, else 0. */
  const isHighlighted = Fn(([offset]: [Node<'vec2'>]) => {
    const id = plantIdAt(plantId, texelAt(plantId, offset));
    const hit = float(0).toVar();
    If(id.notEqual(uint(0)), () => {
      Loop({ start: uint(0), end: count, type: 'uint', condition: '<' }, ({ i }) => {
        If((ids.element(i) as unknown as Node<'uint'>).equal(id), () => {
          hit.assign(1);
          Break();
        });
      });
    });
    return hit;
  });

  // The ring: pixels that are not highlighted themselves next to (at `thickness` px) one that is.
  const onHighlighted = isHighlighted(vec2(0));
  let besideHighlighted: Node<'float'> = float(0);
  for (const [x, y] of EIGHT_DIRECTIONS) besideHighlighted = max(besideHighlighted, isHighlighted(vec2(x, y).mul(thickness).round()));
  const ring = besideHighlighted.mul(float(1).sub(onHighlighted));

  // 1 without a pulse, else swinging between 1 and 0.5 with a sine.
  const swing = float(0.75).add(float(0.25).mul(time.mul(pulse).mul(2 * Math.PI).cos()));
  const lifted = input.color.rgb.mul(float(1).add(brightness.sub(1).mul(swing)));
  const marked = mix(lifted, color, tint.mul(swing).clamp(0, 1));
  const rgb = mix(input.color.rgb, marked, onHighlighted.mul(strength));
  const node = vec4(mix(rgb, outlineColor, ring.mul(strength)), input.color.a);
  // Nothing highlighted: the colour as it is.
  return { node: select(count.equal(uint(0)), input.color, node), update };
}
