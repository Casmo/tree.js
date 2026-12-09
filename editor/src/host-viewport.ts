// Host editing in the preview viewport (ADR 0038): click on the Preview Host (or in the air) to add an Attachment
// Point, and move a point or a Clear Zone with a gizmo. A gizmo drag moves the marker or box only; releasing it
// is ONE store change (one undo step), which the preview then plays as a Re-route.
import * as THREE from 'three/webgpu';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { addPoint, moveClearZone, movePoint } from './host-edits';
import type { PanelContext } from './panels/types';
import type { Vec3Tuple } from './store';

/** What the gizmo is on: an Attachment Point or a Clear Zone, by index. */
export type HostSelection = { kind: 'point' | 'zone'; index: number } | null;

const tuple = (vector: THREE.Vector3): Vec3Tuple => [vector.x, vector.y, vector.z].map((n) => Math.round(n * 1000) / 1000) as unknown as Vec3Tuple;

export class HostViewport {
  /** True while the next click on the viewport adds an Attachment Point. */
  adding = false;
  selected: HostSelection = null;
  readonly gizmo: TransformControls;
  private readonly context: PanelContext;
  private readonly element: HTMLElement;
  private readonly raycaster = new THREE.Raycaster();
  private readonly listeners = new Set<() => void>();

  constructor(context: PanelContext) {
    this.context = context;
    const { preview, store } = context;
    this.element = preview.renderer.domElement;
    this.gizmo = new TransformControls(preview.camera, this.element);
    this.gizmo.setSize(0.8);
    const helper = this.gizmo.getHelper();
    helper.name = 'host-gizmo';
    preview.scene.add(helper);
    this.gizmo.addEventListener('dragging-changed', (event) => {
      preview.controls.enabled = !event.value;
    });
    this.gizmo.addEventListener('change', () => preview.requestRender());
    this.gizmo.addEventListener('mouseUp', () => this.commitDrag());

    const parent = this.element.parentElement ?? this.element;
    parent.addEventListener('pointerdown', (event) => this.onPointerDown(event), { capture: true });
    window.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && this.adding) this.setAdding(false);
    });
    // The gizmo follows its marker or box when they are rebuilt, and leaves when they go.
    store.subscribe(() => this.reattach());
    preview.onHostScene(() => this.reattach());
  }

  /** Calls `listener` when the adding mode or the selection changes; returns the unsubscribe. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }

  setAdding(on: boolean): void {
    this.adding = on;
    this.element.style.cursor = on ? 'copy' : '';
    this.notify();
  }

  /** Puts the gizmo on a point or Clear Zone (null: off). */
  select(selection: HostSelection): void {
    this.selected = selection;
    this.reattach();
    this.notify();
  }

  /** The marker or box the selection names, once the preview shows it. */
  private target(): THREE.Object3D | null {
    const { overlay } = this.context.preview;
    const selection = this.selected;
    if (!selection || this.context.store.state.definition.habit !== 'climber') return null;
    return (selection.kind === 'point' ? overlay.points.children[selection.index] : overlay.zones[selection.index]) ?? null;
  }

  private reattach(): void {
    // Let the preview catch up first (it builds markers and boxes as it reconciles).
    queueMicrotask(() => {
      const target = this.target();
      if (this.gizmo.dragging) return;
      if (target && this.gizmo.object !== target) this.gizmo.attach(target);
      else if (!target && this.gizmo.object) this.gizmo.detach();
      this.context.preview.requestRender();
    });
  }

  /** A gizmo drag ended: the marker's or box's place goes into the store. */
  private commitDrag(): void {
    const object = this.gizmo.object;
    const selection = this.selected;
    if (!object || !selection) return;
    const { store, preview } = this.context;
    const position = tuple(object.position);
    if (selection.kind === 'point') store.set({ points: movePoint(preview.points, selection.index, position) });
    else store.set({ clearZones: moveClearZone(store.state.clearZones, selection.index, position) });
  }

  private onPointerDown(event: PointerEvent): void {
    if (!this.adding || event.button !== 0 || event.target !== this.element) return;
    event.stopPropagation();
    event.preventDefault();
    const { preview, store } = this.context;
    const rect = this.element.getBoundingClientRect();
    const ndc = new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, preview.camera);
    const host = preview.host?.object;
    const [hit] = host ? this.raycaster.intersectObject(host, true) : [];
    // On the Host where the click hits it, else in the air: as far away as the point the camera orbits.
    const position = hit
      ? hit.point
      : this.raycaster.ray.intersectPlane(
          new THREE.Plane().setFromNormalAndCoplanarPoint(preview.camera.getWorldDirection(new THREE.Vector3()), preview.controls.target),
          new THREE.Vector3(),
        );
    if (!position) return;
    const points = addPoint(preview.points, tuple(position));
    store.set({ points });
    this.setAdding(false);
    this.select({ kind: 'point', index: points.length - 1 });
  }
}
