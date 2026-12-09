import { describe, expect, it } from 'vitest';
import { createPlant, type ClimberSkeleton, type Plant } from '@casmo/tree.js';
import lowPoly from '@casmo/tree.js/styles/low-poly';
import { loadSpecies } from '@casmo/tree.js/species';
import { demoHost } from './demo-hosts';

const skeletonOf = (plant: Plant) => plant.data.skeleton as ClimberSkeleton;
const nodes = (plant: Plant) => skeletonOf(plant).strands.flatMap((strand) => strand.nodes);

describe('the Demo Hosts (ADR 0034, shared by the Tree Editor and the Tree Site)', () => {
  it('Common Ivy climbs the Wall and spills over its top as Curtains', async () => {
    const ivy = lowPoly.apply(await loadSpecies('common-ivy'));
    const wall = demoHost('wall');
    wall.updateMatrixWorld(true);
    const plant = createPlant(ivy, { seed: 1, host: { objects: [wall] }, worker: false });
    expect(skeletonOf(plant).groundCover).toBe(false);
    const all = nodes(plant);
    expect(all.some((node) => node.normal !== null && node.position[1] > 1)).toBe(true);
    // Over the top: hanging free behind the Wall's front face.
    expect(all.some((node) => node.normal === null && node.position[2] < -0.2)).toBe(true);
  });

  it('a Twiner winds round the Trellis slats and wires, never the Wall behind them', async () => {
    const wisteria = lowPoly.apply(await loadSpecies('chinese-wisteria'));
    const trellis = demoHost('trellis');
    trellis.updateMatrixWorld(true);
    const plant = createPlant(wisteria, { seed: 2, host: { objects: [trellis] }, worker: false });
    const twined = nodes(plant).filter((node) => node.twining?.support);
    expect(twined.length).toBeGreaterThan(20);
    for (const node of twined) expect(node.twining!.support!.radius * 2).toBeLessThan(0.05);
  });
});
