// The Sculpt tools on a Climber (ADR 0031), in the preview viewport on its Preview Host: click a Strand to Cut it
// there or set its leaf coverage from there on (Leaves), or drag a free part of it (a Curtain) to turn it about
// its last cling (Move; Shift also stretches it). The part a press would sculpt is outlined while hovering. A
// Move drag turns the outline only; releasing it is ONE store change (one undo step), and the preview then
// routes the sculpted Climber afresh. A press that misses the Climber still orbits. Escape cancels a drag.
import * as THREE from 'three/webgpu';
import type { ClimberDefinition, ClimberSkeleton, ClimberStrand, Plant, Vec3 } from '@casmo/tree.js';
import type { PanelContext } from '../panels/types';
import { dragTurn, nearestStrandPoint, strandPivot, type StrandPoint } from './pick';
import { cutStrand, moveStrand, paintStrand, type MoveDelta } from './sculpts';
import type { SculptTool } from './viewport';

const HIGHLIGHT = '#ff7a1a';

interface Drag {
  at: StrandPoint;
  pivot: Vec3;
  from: Vec3;
  plane: THREE.Plane;
  delta: MoveDelta | null;
}

export class StrandSculptViewport {
  tool: SculptTool = 'none';
  /** Leaf coverage the Leaves tool sets (0 = bare .. 1 = all leaves). */
  coverage = 0;

  private readonly context: PanelContext;
  private readonly element: HTMLElement;
  private readonly raycaster = new THREE.Raycaster();
  private readonly highlight: THREE.LineSegments;
  private drag: Drag | null = null;

  constructor(context: PanelContext) {
    this.context = context;
    const { preview } = context;
    this.element = preview.renderer.domElement;
    this.highlight = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicNodeMaterial({ color: HIGHLIGHT, depthTest: false, transparent: true }));
    this.highlight.name = 'strand-sculpt-highlight';
    this.highlight.renderOrder = 10;
    this.highlight.frustumCulled = false;
    this.highlight.matrixAutoUpdate = false;
    this.highlight.visible = false;
    preview.scene.add(this.highlight);

    const parent = this.element.parentElement ?? this.element;
    parent.addEventListener('pointerdown', (event) => this.onPointerDown(event), { capture: true });
    this.element.addEventListener('pointermove', (event) => this.onPointerMove(event));
    this.element.addEventListener('pointerup', (event) => this.onPointerUp(event));
    this.element.addEventListener('pointercancel', () => this.cancel());
    this.element.addEventListener('pointerleave', () => !this.drag && this.outline(null));
    window.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && this.drag) this.cancel();
    });
  }

  /** The Climber on show (null for other Habits). */
  private get climber(): Plant<ClimberDefinition> | null {
    const plant = this.context.preview.plant;
    return plant?.definition.habit === 'climber' && this.context.store.state.definition.habit === 'climber' ? (plant as Plant<ClimberDefinition>) : null;
  }

  setTool(tool: SculptTool): void {
    this.cancel();
    this.tool = tool;
  }

  private ndc(event: PointerEvent): THREE.Vector2 {
    const rect = this.element.getBoundingClientRect();
    return new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
  }

  /** The point on a Strand under the pointer, or null. */
  pick(event: PointerEvent): (StrandPoint & { strandData: ClimberStrand; world: THREE.Vector3 }) | null {
    const climber = this.climber;
    if (!climber) return null;
    this.raycaster.setFromCamera(this.ndc(event), this.context.preview.camera);
    climber.updateMatrixWorld();
    const [hit] = this.raycaster.intersectObjects([climber.wood, climber.leaves], false);
    if (!hit) return null;
    const { strands } = climber.data.skeleton as ClimberSkeleton;
    const at = nearestStrandPoint(strands, climber.worldToLocal(hit.point.clone()).toArray());
    const strandData = at && strands.find((strand) => strand.id === at.strand);
    return at && strandData ? { ...at, strandData, world: hit.point.clone() } : null;
  }

  private onPointerDown(event: PointerEvent): void {
    if (this.tool === 'none' || event.button !== 0 || event.target !== this.element || !this.climber) return;
    const hit = this.pick(event);
    if (!hit) return; // empty space: orbit as usual
    event.stopPropagation();
    event.preventDefault();
    const { store } = this.context;
    const { definition, seed } = store.state;
    if (definition.habit !== 'climber') return;
    if (this.tool === 'cut') return this.commit(cutStrand(definition, seed, hit.strand, hit.distance));
    if (this.tool === 'paint') return this.commit(paintStrand(definition, seed, hit.strand, hit.distance, this.coverage));
    const climber = this.climber!;
    const pivot = strandPivot((climber.data.skeleton as ClimberSkeleton).strands, hit.strandData, hit.distance);
    if (!pivot) {
      this.context.report('A clinging part of a Strand cannot be moved: drag a free part (a Curtain).');
      return;
    }
    this.element.setPointerCapture(event.pointerId);
    const normal = this.context.preview.camera.getWorldDirection(new THREE.Vector3());
    this.drag = {
      at: hit,
      pivot,
      from: climber.worldToLocal(hit.world.clone()).toArray(),
      plane: new THREE.Plane().setFromNormalAndCoplanarPoint(normal, hit.world),
      delta: null,
    };
    this.outline(hit);
  }

  private onPointerMove(event: PointerEvent): void {
    if (this.tool === 'none' || !this.climber) return;
    const drag = this.drag;
    if (!drag) {
      this.outline(this.pick(event));
      return;
    }
    this.raycaster.setFromCamera(this.ndc(event), this.context.preview.camera);
    const world = this.raycaster.ray.intersectPlane(drag.plane, new THREE.Vector3());
    if (!world) return;
    drag.delta = dragTurn(drag.pivot, drag.from, this.climber.worldToLocal(world).toArray(), event.shiftKey);
    this.outline(drag.at, drag);
  }

  private onPointerUp(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag) return;
    if (this.element.hasPointerCapture(event.pointerId)) this.element.releasePointerCapture(event.pointerId);
    this.drag = null;
    const { definition, seed } = this.context.store.state;
    if (drag.delta && definition.habit === 'climber') this.commit(moveStrand(definition, seed, drag.at.strand, drag.at.distance, drag.delta));
    else this.outline(null);
  }

  cancel(): void {
    this.drag = null;
    this.outline(null);
  }

  private commit(definition: ClimberDefinition): void {
    try {
      this.context.store.set({ definition });
      this.context.report(null);
    } catch (error) {
      this.context.report(error instanceof Error ? error.message : String(error));
    }
    this.outline(null);
  }

  /**
   * Outlines the part of the Strand a press at `at` sculpts: from the point on (from its last cling for a Move),
   * turned as `drag` turns it so far.
   */
  private outline(at: StrandPoint | null, drag?: Drag): void {
    const climber = this.climber;
    const positions: number[] = [];
    const strand = at && climber ? (climber.data.skeleton as ClimberSkeleton).strands.find((s) => s.id === at.strand) : undefined;
    if (strand && climber) {
      const from = strand.nodes[0]!.distance + at!.distance;
      // From the node before the point on (the whole free part for a Move: from its pivot).
      const first = Math.max(0, strand.nodes.findIndex((node) => node.distance >= from) - 1);
      const nodes = strand.nodes.slice(drag ? strand.nodes.findIndex((node) => node.position === drag.pivot) : first);
      for (let i = 0; i + 1 < nodes.length; i++) positions.push(...nodes[i]!.position, ...nodes[i + 1]!.position);
      const matrix = this.highlight.matrix.copy(climber.matrixWorld);
      if (drag?.delta) {
        const [x, y, z] = drag.pivot;
        const turn = new THREE.Matrix4().compose(new THREE.Vector3(), new THREE.Quaternion(...drag.delta.rotation), new THREE.Vector3().setScalar(drag.delta.scale));
        matrix.multiply(new THREE.Matrix4().makeTranslation(x, y, z)).multiply(turn).multiply(new THREE.Matrix4().makeTranslation(-x, -y, -z));
      }
      this.highlight.matrixWorldNeedsUpdate = true;
    }
    const visible = positions.length > 0;
    if (!visible && !this.highlight.visible) return;
    this.highlight.geometry.dispose();
    this.highlight.geometry = new THREE.BufferGeometry();
    this.highlight.geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    this.highlight.visible = visible;
    this.context.preview.requestRender();
  }
}
