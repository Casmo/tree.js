// The Preview Host scenes (ADR 0038): what a Climber grows over in the preview. The Wall and Trellis are the
// shared Demo Hosts (site/src/demo-hosts.ts), the Tree a Catalogue Oak in the design's Style with its trunk
// just behind the Rooting Point, None nothing (ground cover), and the designer's own glTF from IndexedDB with
// its `attach_*` empties as Attachment Points. Each brings its preset Attachment Points (the Demo Hosts' few, the
// glTF's empties), which the designer may edit (the editor's `points`).
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { attachmentPointsFrom, createPlant, type Host, type Plant, type StyleName } from '@casmo/tree.js';
import { demoHost, demoHostPoints } from '../../site/src/demo-hosts';
import { loadHostModel } from './gltf-store';
import { loadStart } from './starts';
import type { EditorPoint, PreviewHostKind } from './store';

/** How far the oak's trunk surface stands behind the Rooting Point, metres. */
const TREE_GAP = 0.15;

export interface PreviewHostScene {
  kind: PreviewHostKind;
  /** What to add to the preview's scene (null for None). */
  object: THREE.Object3D | null;
  /** The Climber's Host as the Preview Host brings it (undefined for None), without the editor's points and Clear Zones. */
  host: Host | undefined;
  /** The Attachment Points it brings, in the space around the Rooting Point (shown and edited as the editor's points). */
  presets: EditorPoint[];
  /** The Catalogue Oak on the Tree Preview Host. */
  tree: Plant | null;
  /** The Style the oak was grown in. */
  style: StyleName | null;
  dispose(): void;
}

function disposeObject(object: THREE.Object3D): void {
  object.traverse((child) => {
    if (child instanceof THREE.Mesh) child.geometry.dispose();
  });
}

/**
 * The Preview Host scene of `kind`; null for an own glTF that is not stored (any more) or cannot be read: the
 * preview then falls back to the Wall.
 */
export async function previewHostScene(kind: PreviewHostKind, style: StyleName): Promise<PreviewHostScene | null> {
  switch (kind) {
    case 'none':
      return { kind, object: null, host: undefined, presets: [], tree: null, style: null, dispose: () => {} };
    case 'wall':
    case 'trellis': {
      const object = demoHost(kind);
      return { kind, object, host: { objects: [object] }, presets: demoHostPoints(kind), tree: null, style: null, dispose: () => disposeObject(object) };
    }
    case 'tree': {
      const oak = await loadStart(`oak/${style}`);
      const tree = createPlant(oak, { seed: 1 });
      tree.name = 'Preview Host Tree';
      if (oak.habit === 'tree') tree.position.z = -(oak.tree.trunk.radius + TREE_GAP);
      tree.updateMatrixWorld(true);
      return { kind, object: tree, host: { objects: [tree] }, presets: [], tree, style, dispose: () => tree.dispose() };
    }
    case 'gltf': {
      const model = await loadHostModel();
      if (!model) return null;
      try {
        const gltf = await new GLTFLoader().parseAsync(model.data, '');
        const object = gltf.scene;
        object.name = model.name;
        object.updateMatrixWorld(true);
        const points = attachmentPointsFrom(object);
        // Where each empty is, around the Rooting Point (the model is not moved).
        const presets = points.map(({ name, object: empty }): EditorPoint => ({ name, position: empty!.getWorldPosition(new THREE.Vector3()).toArray() }));
        return { kind, object, host: { objects: [object], points }, presets, tree: null, style: null, dispose: () => disposeObject(object) };
      } catch (error) {
        console.warn('Tree Editor: the own glTF Preview Host could not be read', error);
        return null;
      }
    }
  }
}
