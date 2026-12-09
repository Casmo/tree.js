// The Host a Climber grows over in the Species Page Viewer (ADR 0034): the Wall or the Trellis Demo Host
// (site/src/demo-hosts.ts, with the Attachment Points along the Wall's top), or a Tree: a Catalogue Oak in the
// Viewer's Style with its trunk just behind the Rooting Point, which the Climber Rides.
import * as THREE from 'three/webgpu';
import { attachmentPointsFrom, createPlant, type Host, type Plant, type PlantShaderHooks, type PlantStyle, type Wind } from '@casmo/tree.js';
import { loadSpecies } from '@casmo/tree.js/species';
import { demoHost } from './demo-hosts';
import type { ViewerHost } from './viewer-state';

/** How far the oak's trunk surface stands behind the Rooting Point, metres (as the Tree Editor's Tree Preview Host). */
const TREE_GAP = 0.15;
/** The Seed of the Catalogue Oak. */
const TREE_SEED = 1;

export interface ViewerHostScene {
  kind: ViewerHost;
  /** What goes in the scene. */
  object: THREE.Object3D;
  /** The Climber's Host. */
  host: Host;
  /** The Catalogue Oak of the Tree Host (null for the Wall and Trellis). */
  tree: Plant | null;
  dispose(): void;
}

/** What the oak shares with the Climber on show: the Viewer's Wind, Snow Cover hooks, Growth and Season. */
export interface ViewerHostLook {
  wind: Wind;
  shaderHooks: PlantShaderHooks;
  growth: number;
  season: number;
}

/** The Host scene of `kind`, its objects' world matrices up to date (the Climber stands at the origin). */
export async function viewerHostScene(kind: ViewerHost, style: PlantStyle, look: ViewerHostLook): Promise<ViewerHostScene> {
  if (kind === 'tree') {
    const oak = style.apply(await loadSpecies('oak'));
    const tree = createPlant(oak, { seed: TREE_SEED, ...look });
    tree.name = 'Host Tree';
    if (oak.habit === 'tree') tree.position.z = -(oak.tree.trunk.radius + TREE_GAP);
    tree.updateMatrixWorld(true);
    return { kind, object: tree, host: { objects: [tree] }, tree, dispose: () => tree.dispose() };
  }
  const object = demoHost(kind);
  object.updateMatrixWorld(true);
  return {
    kind,
    object,
    host: { objects: [object], points: attachmentPointsFrom(object) },
    tree: null,
    dispose: () =>
      object.traverse((child) => {
        if (child instanceof THREE.Mesh) child.geometry.dispose();
      }),
  };
}
