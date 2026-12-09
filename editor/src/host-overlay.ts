// What the preview draws of a Climber's Host edits (ADR 0038): a marker per Attachment Point and a see-through box
// per Clear Zone. The boxes are the Clear Zones the Climber's Host is given (`host.clear`, read by their world
// bounds): kept per index and moved in place, so the Host Watch sees an edit as a moved zone (and a gizmo stays on
// what it moves).
import * as THREE from 'three/webgpu';
import type { EditorClearZone, EditorPoint } from './store';

/** How big an Attachment Point marker is, metres. */
const MARKER_RADIUS = 0.035;

const markerGeometry = new THREE.SphereGeometry(MARKER_RADIUS, 16, 12);
const markerMaterial = new THREE.MeshBasicNodeMaterial({ color: '#ff7a1a', depthTest: false, transparent: true });
const zoneGeometry = new THREE.BoxGeometry(1, 1, 1);
const zoneMaterial = new THREE.MeshBasicNodeMaterial({ color: '#e0405a', transparent: true, opacity: 0.18, depthWrite: false });
const zoneEdges = new THREE.EdgesGeometry(zoneGeometry);
const zoneEdgeMaterial = new THREE.LineBasicNodeMaterial({ color: '#e0405a' });

export class HostOverlay {
  /** Everything drawn (add it to the scene once). */
  readonly group = new THREE.Group();
  /** One marker per Attachment Point, in order (`userData.point` = its index). */
  readonly points = new THREE.Group();
  /** One box per Clear Zone, in order (`userData.zone` = its index): the Host's Clear Zones. */
  readonly zones: THREE.Mesh[] = [];
  private readonly zoneGroup = new THREE.Group();

  constructor() {
    this.group.name = 'host-overlay';
    this.points.name = 'attachment-points';
    this.zoneGroup.name = 'clear-zones';
    this.group.add(this.points, this.zoneGroup);
  }

  /** Shows the markers of `points` (the same marker per index, so a gizmo stays on it). */
  setPoints(points: readonly EditorPoint[]): void {
    while (this.points.children.length > points.length) this.points.remove(this.points.children.at(-1)!);
    points.forEach((point, index) => {
      let marker = this.points.children[index];
      if (!marker) {
        marker = new THREE.Mesh(markerGeometry, markerMaterial);
        marker.renderOrder = 11;
        marker.userData.point = index;
        this.points.add(marker);
      }
      marker.name = `attachment point ${point.name}`;
      marker.position.set(...point.position);
    });
    this.group.updateMatrixWorld(true);
  }

  /** Puts the boxes where `zones` are (the same box per index, so a change reads as a move). */
  setZones(zones: readonly EditorClearZone[]): void {
    while (this.zones.length > zones.length) this.zoneGroup.remove(this.zones.pop()!);
    zones.forEach((zone, index) => {
      let box = this.zones[index];
      if (!box) {
        box = new THREE.Mesh(zoneGeometry, zoneMaterial);
        box.name = `clear zone ${index + 1}`;
        box.userData.zone = index;
        box.renderOrder = 9;
        // The outline is a line, not a mesh: the Climber reads the box only.
        box.add(new THREE.LineSegments(zoneEdges, zoneEdgeMaterial));
        this.zones.push(box);
        this.zoneGroup.add(box);
      }
      box.position.set(...zone.position);
      box.scale.set(...zone.size);
    });
    this.group.updateMatrixWorld(true);
  }
}
