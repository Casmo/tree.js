// Shared by the vanilla and forest examples (and e2e/snow-cover.spec.ts): Snow Cover, the ready-made Tree
// Shader Hook from the opt-in `@casmo/tree.js/weather` entry, on the scene-wide snow amount. The entry is
// loaded only once snow is asked for.
import { dot, select, vec3 } from 'three/tsl';
import type { PlantShaderHook, PlantShaderHooks } from '@casmo/tree.js';
import type { SnowCoverHooks, SnowCoverSettings } from '@casmo/tree.js/weather';

/** What `setSnow` changes: which hooks are set, the scene-wide amount and the Snow Cover settings. */
export interface SnowExampleOptions {
  /** 'snow': Snow Cover; 'facing': the facing test hook (below); 'none': no hook. */
  hook?: 'snow' | 'facing' | 'none';
  amount?: number;
  settings?: SnowCoverSettings;
}

let snowCover: SnowCoverHooks | undefined;

/**
 * A test hook that paints what a surface faces, by the same world normal (the surface's own) Snow Cover reads: magenta where
 * it faces up (normal y > 0.85), cyan where it faces down (normal y < -0.1), elsewhere the colour's grey
 * (so a Style's own teal or pink is never taken for either).
 */
const facing: PlantShaderHook = ({ color, surfaceNormal }) => {
  const y = surfaceNormal.normalize().y;
  return select(y.greaterThan(0.85), vec3(1, 0, 1), select(y.lessThan(-0.1), vec3(0, 1, 1), vec3(dot(color, vec3(0.2126, 0.7152, 0.0722)))));
};
const facingHooks: PlantShaderHooks = { bark: facing, leaves: facing, fruit: facing };

/** Applies `options` with `setHooks` (the Tree's or Forest's `shaderHooks`). */
export async function setSnow(setHooks: (hooks: PlantShaderHooks) => void, { hook, amount, settings }: SnowExampleOptions): Promise<void> {
  if (hook === 'facing') setHooks(facingHooks);
  if (hook === 'none') setHooks({});
  if (hook !== 'snow' && amount === undefined && !settings) return;
  const { sceneSnow, snowCoverHooks } = await import('@casmo/tree.js/weather');
  snowCover ??= snowCoverHooks();
  if (hook === 'snow') setHooks(snowCover);
  if (amount !== undefined) sceneSnow.amount = amount;
  if (settings) snowCover.set(settings);
}
