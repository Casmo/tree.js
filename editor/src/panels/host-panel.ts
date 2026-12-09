// Host (ADR 0038, ADR 0031): the Preview Host's Attachment Points and the preview's Clear Zones. Add a point by
// clicking on the Host (or in the air), name it, and move it with the gizmo (or type where it is); a Demo Host's
// preset points and an own glTF's `attach_*` empties are listed too and can be removed. Clear Zones are boxes:
// add one, move it with the gizmo, size it. They are session state (autosaved, in the exported host snippet),
// never in the Definition, and every edit is a Host change the Climber re-routes on.
import { addClearZone, removeClearZone, removePoint, renamePoint, resizeClearZone, moveClearZone, movePoint } from '../host-edits';
import { HostViewport, type HostSelection } from '../host-viewport';
import type { Vec3Tuple } from '../store';
import type { Panel, PanelContext } from './types';

const AXES = ['x', 'y', 'z'] as const;
const SIZES = ['width', 'height', 'depth'] as const;

export const hostPanel: Panel = {
  id: 'host',
  title: 'Host',
  habits: ['climber'],
  render(context) {
    const viewport = new HostViewport(context);
    const root = document.createElement('div');

    const points = document.createElement('fieldset');
    points.id = 'host-points';
    const pointsLegend = document.createElement('legend');
    pointsLegend.textContent = 'Attachment Points';
    const add = document.createElement('button');
    add.type = 'button';
    add.id = 'host-add-point';
    add.textContent = 'Add point';
    add.title = 'Then click on the Host to put an Attachment Point there, or in the air (Escape: cancel)';
    add.addEventListener('click', () => viewport.setAdding(!viewport.adding));
    const pointHint = document.createElement('p');
    pointHint.className = 'hint';
    const pointList = document.createElement('ul');
    pointList.className = 'host-items';
    points.append(pointsLegend, add, pointHint, pointList);

    const zones = document.createElement('fieldset');
    zones.id = 'host-zones';
    const zonesLegend = document.createElement('legend');
    zonesLegend.textContent = 'Clear Zones';
    const addZone = document.createElement('button');
    addZone.type = 'button';
    addZone.id = 'host-add-zone';
    addZone.textContent = 'Add Clear Zone';
    addZone.title = 'A box the Strands stop at, as if pruned (a window, a door)';
    addZone.addEventListener('click', () => {
      const { store, preview } = context;
      const target = preview.controls.target;
      const clearZones = addClearZone(store.state.clearZones, [round(target.x), round(target.y), round(target.z)]);
      store.set({ clearZones });
      viewport.select({ kind: 'zone', index: clearZones.length - 1 });
    });
    const zoneList = document.createElement('ul');
    zoneList.className = 'host-items';
    zones.append(zonesLegend, addZone, zoneList);

    const render = (): void => {
      add.setAttribute('aria-pressed', String(viewport.adding));
      pointHint.textContent = viewport.adding
        ? 'Click on the Host, or in the air, to put the point there.'
        : 'Named places that attract nearby Strands to cling there.';
      pointList.replaceChildren(...context.preview.points.map((point, index) => pointRow(context, viewport, point.name, point.position, index)));
      zoneList.replaceChildren(...context.store.state.clearZones.map((zone, index) => zoneRow(context, viewport, zone.position, zone.size, index)));
    };
    context.store.subscribe((state, previous) => {
      if (state.points !== previous.points || state.clearZones !== previous.clearZones || state.previewHost !== previous.previewHost) render();
    });
    context.preview.onHostScene(render);
    viewport.subscribe(render);
    render();
    root.append(points, zones);
    return root;
  },
};

const round = (n: number): number => Math.round(n * 1000) / 1000;

/** A number input that commits on change. */
function numberInput(label: string, value: number, step: number, commit: (value: number) => void): HTMLInputElement {
  const input = document.createElement('input');
  Object.assign(input, { type: 'number', step: String(step), value: String(round(value)) });
  input.setAttribute('aria-label', label);
  input.title = label;
  input.addEventListener('change', () => {
    if (Number.isFinite(input.valueAsNumber)) commit(input.valueAsNumber);
  });
  return input;
}

function button(text: string, label: string, onClick: () => void): HTMLButtonElement {
  const element = document.createElement('button');
  element.type = 'button';
  element.textContent = text;
  element.setAttribute('aria-label', label);
  element.title = label;
  element.addEventListener('click', onClick);
  return element;
}

/** The gizmo toggle of one item. */
function gizmoButton(viewport: HostViewport, selection: NonNullable<HostSelection>, label: string): HTMLButtonElement {
  const on = viewport.selected?.kind === selection.kind && viewport.selected.index === selection.index;
  const element = button('Gizmo', `Move ${label} with the gizmo`, () => viewport.select(on ? null : selection));
  element.setAttribute('aria-pressed', String(on));
  return element;
}

function pointRow(context: PanelContext, viewport: HostViewport, name: string, position: Vec3Tuple, index: number): HTMLElement {
  const { store, preview } = context;
  const item = document.createElement('li');
  const label = `Attachment Point ${index + 1}`;
  const nameInput = document.createElement('input');
  nameInput.type = 'text';
  nameInput.value = name;
  nameInput.setAttribute('aria-label', `${label} name`);
  nameInput.addEventListener('change', () => {
    const renamed = renamePoint(preview.points, index, nameInput.value);
    if (renamed === preview.points) nameInput.value = name; // empty or taken: kept
    else store.set({ points: renamed });
  });
  const coordinates = AXES.map((axis, a) =>
    numberInput(`${label} ${axis}`, position[a]!, 0.05, (value) => {
      const moved = [...position] as [number, number, number];
      moved[a] = value;
      store.set({ points: movePoint(preview.points, index, moved) });
    }),
  );
  const remove = button('×', `Remove Attachment Point ${name}`, () => {
    if (viewport.selected?.kind === 'point') viewport.select(null);
    store.set({ points: removePoint(preview.points, index) });
  });
  item.append(nameInput, gizmoButton(viewport, { kind: 'point', index }, `Attachment Point ${name}`), remove, ...coordinates);
  return item;
}

function zoneRow(context: PanelContext, viewport: HostViewport, position: Vec3Tuple, size: Vec3Tuple, index: number): HTMLElement {
  const { store } = context;
  const item = document.createElement('li');
  const label = `Clear Zone ${index + 1}`;
  const title = document.createElement('span');
  title.textContent = label;
  const coordinates = AXES.map((axis, a) =>
    numberInput(`${label} ${axis}`, position[a]!, 0.05, (value) => {
      const moved = [...position] as [number, number, number];
      moved[a] = value;
      store.set({ clearZones: moveClearZone(store.state.clearZones, index, moved) });
    }),
  );
  const sizes = SIZES.map((axis, a) =>
    numberInput(`${label} ${axis}`, size[a]!, 0.05, (value) => {
      const sized = [...size] as [number, number, number];
      sized[a] = value;
      const resized = resizeClearZone(store.state.clearZones, index, sized);
      if (resized !== store.state.clearZones) store.set({ clearZones: resized });
    }),
  );
  const remove = button('×', `Remove ${label}`, () => {
    if (viewport.selected?.kind === 'zone') viewport.select(null);
    store.set({ clearZones: removeClearZone(store.state.clearZones, index) });
  });
  item.append(title, gizmoButton(viewport, { kind: 'zone', index }, label), remove, ...coordinates, ...sizes);
  return item;
}
