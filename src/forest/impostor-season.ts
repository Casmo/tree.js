// The Impostor's Season atlas texel (ADR 0010), as pure maths: what the bake writes for a leaf and
// how the Impostor shader reads it back (the TSL twins are in impostor.ts and impostor-material.ts).
// No three.js at runtime.
import type { PartSeason } from '../season/profile';

/** A texel: r = timing shift (−1..1 as 0..1), g = coverage rank, b = flower rank, a = 1 on leaves. */
export type SeasonTexel = readonly [number, number, number, number];

/** The leaf timing shift is within ±`variation.season` (at most 1); the atlas keeps it as `shift · SCALE + 0.5`. */
export const SEASON_SHIFT_SCALE = 0.5;

/** The texel the bake writes for a leaf (`aSeason`), or for wood (`null`: empty). */
export function encodeSeasonTexel(part: PartSeason | null): SeasonTexel {
  if (!part) return [0, 0, 0, 0];
  return [part.shift * SEASON_SHIFT_SCALE + 0.5, part.coverageRank, part.flowerRank, 1];
}

/**
 * The leaf Season timing a (filtered, premultiplied) texel pictures: divided by its leaf share `a`
 * (mipmaps and frame blends mix texels with the empty background).
 */
export function decodeSeasonTexel(texel: SeasonTexel): PartSeason {
  const a = Math.max(texel[3], 1e-4);
  return { shift: (texel[0] / a - 0.5) / SEASON_SHIFT_SCALE, coverageRank: texel[1] / a, flowerRank: texel[2] / a };
}

/**
 * The plant texel (the Impostor's `climber` atlas, Dressed Variants only, ADR 0032): r = 1 where the Variant's
 * Climber drew the texel, 0 where its tree (or Shrub) did; a = 1. It says whose Season Profile the texel's
 * Season data belongs to.
 */
export function encodePlantTexel(climber: boolean): SeasonTexel {
  return [climber ? 1 : 0, 0, 0, 1];
}

/** Whether a (filtered, premultiplied) plant texel of colour coverage `coverage` pictures the Climber: most of it is Climber. */
export function picturesClimber(plant: SeasonTexel, coverage: number): boolean {
  return plant[0] / Math.max(coverage, 1e-4) > 0.5;
}

/**
 * The Season Profile an Impostor leaf texel is drawn with (ADR 0032): its own plant's, so evergreen ivy stays
 * green on a bare winter tree and a Virginia creeper turns red on its own schedule.
 */
export function texelProfile<P>(profiles: { host: P; climber: P | null }, plant: SeasonTexel | null, coverage: number): P {
  return profiles.climber !== null && plant !== null && picturesClimber(plant, coverage) ? profiles.climber : profiles.host;
}
