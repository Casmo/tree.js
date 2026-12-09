// The Viewer on a Species Page, wired up: owns the Viewer state (from the URL), keeps the 3D view,
// the controls, the URL, the remembered Style and the test handle (`window.treeSite.viewer`) in step.
// Without WebGPU or WebGL2 the pre-rendered image stays, with a "needs a modern browser" note; if the
// Viewer fails later (a tree cannot be loaded or generated) the image comes back, with a note saying so.
import type { Habit } from '@casmo/tree.js';
import type { SpeciesName } from '@casmo/tree.js/species';
import { prefersReducedMotion, supports3D } from './browser';
import { browserStorage, linkStyle } from './page';
import { rememberStyle } from './remembered-style';
import { createViewerControls } from './viewer-controls';
import { newSeed, parseViewerState, viewerSearch, type ViewerState } from './viewer-state';
import { Viewer } from './viewer';

export type ViewerHandleStatus = 'loading' | 'ready' | 'unsupported' | 'error';

/** `window.treeSite.viewer`: the Viewer's test handle. */
export interface ViewerHandle {
  /** 'ready' = the current state's tree is drawn; 'unsupported' = no WebGPU or WebGL2 (image shown). */
  status: ViewerHandleStatus;
  /** The GPU backend in use, 'webgpu' or 'webgl2' (WebGPURenderer's fallback). */
  backend?: string;
  error?: string;
  /** What the Viewer shows (also in the URL). */
  state: ViewerState;
  /** Whether the camera still turns by itself (until the first touch). */
  readonly autoRotating: boolean;
  /** Trees generated so far (a Style or Seed change adds one, Growth and Season never do). */
  readonly generations: number;
  /** The live tree's own Growth and Season (undefined before the first tree). */
  readonly treeGrowth: number | undefined;
  readonly treeSeason: number | undefined;
  /** Whether the live tree's Fruit part is shown (undefined before the first tree). */
  readonly fruitVisible: boolean | undefined;
  /** Whether the live plant's Flowers part is shown (undefined before the first plant). */
  readonly flowersVisible: boolean | undefined;
  /** The Host the live Climber grows over ('wall', 'trellis', 'tree'), or null (no Climber yet, another Habit). */
  readonly host: ViewerState['host'] | null;
  /** Whether the live Climber Rides a Tree (the Catalogue Oak of the Tree Host). */
  readonly ridesTree: boolean;
  /**
   * A fingerprint of the live Climber's route (the sum of its Strand nodes' coordinates; 0 for other Habits),
   * which a new Host or Climber Mode changes.
   */
  readonly route: number;
  /** The Viewer's Wind strength (0 = the Wind toggle is off) and Snow Cover amount. */
  readonly windStrength: number;
  readonly snowAmount: number;
  /** The direct light now: the sun by day, the moon at night (Time of Day). */
  readonly light: { color: string; intensity: number; height: number } | undefined;
  /** The scene background colour ('#rrggbb', Time of Day). */
  readonly background: string | undefined;
  /** The Viewer itself (renderer, scene, camera, tree) for later controls and debugging. */
  viewer?: Viewer;
}

declare module './page' {
  interface TreeSiteHandle {
    /** Species Pages: the Viewer's handle. */
    viewer?: ViewerHandle;
  }
}

export interface SpeciesViewerOptions {
  /** The Species id of the page. */
  species: SpeciesName;
  /** The remembered Style (the Viewer's Style when the URL names none). */
  style: ViewerState['style'];
  /** `#species-stage`: the canvas goes in here, over the pre-rendered image. */
  stage: HTMLElement;
  /** Where the controls go (under the stage). */
  controlsParent: HTMLElement;
  /** The Species' Habit: a Climber gets the Host and Climber Mode pickers. */
  habit: Habit;
  /** Whether the Species bears Fruit (the Fruit toggle is only shown then). */
  fruit: boolean;
  /** Whether the Species bears Flowers (the Flowers toggle is only shown then). */
  flowers: boolean;
  /** The page's handle, which gains `viewer`. */
  handle: { viewer?: ViewerHandle };
  /** Called with the state whenever the Style or Seed changes (and once at the start): the page shows the snippet. */
  onShow: (state: ViewerState) => void;
}

/** How long the URL waits for the visitor to stop dragging a slider (browsers limit history updates). */
const URL_DELAY = 150;

/** Starts the Viewer on a Species Page; resolves once it has a GPU backend (or knows it has none). */
export async function startSpeciesViewer(options: SpeciesViewerOptions): Promise<ViewerHandle> {
  const { stage, handle } = options;
  let state = parseViewerState(location.search, { species: options.species, style: options.style });
  const live: { viewer?: Viewer } = {};
  const viewerHandle: ViewerHandle = {
    status: 'loading',
    state,
    get autoRotating() {
      return live.viewer?.autoRotating ?? false;
    },
    get generations() {
      return live.viewer?.generations ?? 0;
    },
    get treeGrowth() {
      return live.viewer?.plant?.growth;
    },
    get treeSeason() {
      return live.viewer?.plant?.season;
    },
    get fruitVisible() {
      return live.viewer?.plant?.fruit.visible;
    },
    get flowersVisible() {
      return live.viewer?.plant?.flowers.visible;
    },
    get host() {
      return live.viewer?.host?.kind ?? null;
    },
    get ridesTree() {
      return (live.viewer?.plant?.hostTree ?? null) !== null;
    },
    get route() {
      const skeleton = live.viewer?.plant?.data.skeleton;
      if (!skeleton || !('strands' in skeleton)) return 0;
      let sum = 0;
      for (const strand of skeleton.strands) for (const { position } of strand.nodes) sum += position[0] + position[1] + position[2];
      return sum;
    },
    get windStrength() {
      return live.viewer?.wind.strength ?? 0;
    },
    get snowAmount() {
      return live.viewer?.snow.amount ?? 0;
    },
    get light() {
      const viewer = live.viewer;
      if (!viewer) return undefined;
      const height = viewer.sun.position.clone().sub(viewer.sun.target.position).normalize().y;
      return { color: `#${viewer.sun.color.getHexString()}`, intensity: viewer.sun.intensity, height };
    },
    get background() {
      const background = live.viewer?.scene.background;
      return background && 'getHexString' in background ? `#${background.getHexString()}` : undefined;
    },
  };
  handle.viewer = viewerHandle;
  options.onShow(state);

  if (!supports3D()) return unsupported(stage, viewerHandle);

  /** Set once the Viewer has failed: the image is back and nothing else changes. */
  let failed = false;
  stage.classList.add('viewer-loading');
  const viewer = new Viewer(stage, {
    autoRotate: !prefersReducedMotion(),
    habit: options.habit,
    onStatus: (status, error) => {
      if (failed) return;
      viewerHandle.status = status;
      stage.setAttribute('aria-busy', String(status === 'loading'));
      if (status === 'ready') stage.classList.replace('viewer-loading', 'viewer-live');
      if (error) {
        viewerHandle.error = error.message;
        console.error(error);
      }
      if (status === 'error') {
        // A tree could not be loaded or generated: back to the pre-rendered image instead of a broken canvas.
        failed = true;
        viewer.dispose();
        controls.element.remove();
        stage.classList.remove('viewer-loading', 'viewer-live');
        stage.removeAttribute('aria-busy');
        delete viewerHandle.viewer;
        live.viewer = undefined;
        fallBackNote(stage, 'The live 3D Viewer stopped working, so here is a picture instead.');
      }
    },
  });
  const canvas = viewer.renderer.domElement;
  canvas.classList.add('viewer-canvas');
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', `${stage.closest('main')?.querySelector('h1')?.textContent ?? 'Tree'} in 3D: drag or use the arrow keys to turn it, scroll or pinch to zoom`);
  try {
    viewerHandle.backend = await viewer.init();
  } catch (error) {
    console.error(error);
    canvas.remove();
    stage.classList.remove('viewer-loading');
    return unsupported(stage, viewerHandle);
  }
  viewerHandle.viewer = live.viewer = viewer;

  let urlTimer: ReturnType<typeof setTimeout> | undefined;
  const writeUrl = () => {
    clearTimeout(urlTimer);
    urlTimer = undefined;
    history.replaceState(history.state, '', `${location.pathname}${viewerSearch(state)}${location.hash}`);
  };
  addEventListener('pagehide', () => urlTimer !== undefined && writeUrl());

  const change = (patch: Partial<ViewerState> | 'new-seed') => {
    const previous = state;
    state = { ...state, ...(patch === 'new-seed' ? { seed: newSeed(state.seed) } : patch) };
    viewerHandle.state = state;
    viewer.show(state);
    controls.update(state);
    if (state.style !== previous.style) {
      rememberStyle(state.style, browserStorage());
      linkStyle(document, state.style);
    }
    if (state.style !== previous.style || state.seed !== previous.seed) options.onShow(state);
    clearTimeout(urlTimer);
    urlTimer = setTimeout(writeUrl, URL_DELAY);
  };
  const controls = createViewerControls(state, change, { fruit: options.fruit, flowers: options.flowers, climber: options.habit === 'climber' });
  options.controlsParent.append(controls.element);
  viewer.show(state);
  // The URL now says exactly what is on show (the Style included), ready to share.
  writeUrl();
  return viewerHandle;
}

function unsupported(stage: HTMLElement, viewerHandle: ViewerHandle): ViewerHandle {
  fallBackNote(stage, 'The live 3D Viewer needs a modern browser with WebGPU or WebGL2, so here is a picture instead.');
  viewerHandle.status = 'unsupported';
  return viewerHandle;
}

/** The note under the stage saying why the pre-rendered image shows instead of the 3D view. */
function fallBackNote(stage: HTMLElement, text: string): void {
  const note = document.createElement('p');
  note.className = 'viewer-note';
  note.textContent = text;
  stage.after(note);
}
