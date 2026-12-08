import type { FlowerPalette, LeafPalette, PlantDefinition } from '../definition';
import { seedRandom } from '../random';

/**
 * Leaf Palettes: the Seed picks one of the Season Profile's `leafPalettes` per tree. The pick has its
 * own random key (`seedRandom`, no stream draws, ADR 0003), so it never shifts any other random number:
 * shapes, Sculpts and Definitions without palettes are untouched.
 */

/** The Leaf Palette the Seed picks for one tree of `definition`; null when it has no Leaf Palettes. */
export function pickLeafPalette(definition: Pick<PlantDefinition, 'season'>, seed: number): LeafPalette | null {
  const palettes = definition.season.leafPalettes;
  if (!palettes?.length) return null;
  return palettes[Math.min(Math.floor(seedRandom(seed, 'leafPalette') * palettes.length), palettes.length - 1)]!;
}

/**
 * The Flower Palette the Seed picks for one Plant of `definition` (ADR 0026); null when its Flowers have no
 * Flower Palettes. Its own random key, like the Leaf Palette's, so it never shifts any other pick.
 */
export function pickFlowerPalette(definition: Pick<PlantDefinition, 'flowers'>, seed: number): FlowerPalette | null {
  const palettes = definition.flowers?.palettes;
  if (!palettes?.length) return null;
  return palettes[Math.min(Math.floor(seedRandom(seed, 'flowerPalette') * palettes.length), palettes.length - 1)]!;
}

/**
 * The Definition one Seed's tree is drawn with: its Season Profile's `leafColor` is the picked Leaf
 * Palette's, and `leafPalettes` holds only that palette (so `pickLeafPalette` on the result gives it
 * back for any Seed, and a shading built from it can read the accent). Likewise its `flowerColor` is the
 * picked Flower Palette's, and `flowers.palettes` holds only that one. The same object when the
 * Definition has neither. Only colours change: the generator reads none of them.
 */
export function definitionForSeed(definition: PlantDefinition, seed: number): PlantDefinition {
  const leaves = pickLeafPalette(definition, seed);
  const flowers = pickFlowerPalette(definition, seed);
  if (!leaves && !flowers) return definition;
  const season = { ...definition.season };
  if (leaves) Object.assign(season, { leafColor: leaves.leafColor, leafPalettes: [leaves] });
  if (flowers) season.flowerColor = flowers.flowerColor;
  return { ...definition, season, ...(flowers && definition.flowers && { flowers: { ...definition.flowers, palettes: [flowers] } }) };
}
