// Home page: forwards old Tree Editor links (/?start=…) to editor/, otherwise boots the page and its
// Showcase: the live grove, the Style strip over it (auto-cycling until the first interaction) and
// click-through to Species Pages, and the Growth and Season sliders. Test handle: `window.treeSite.showcase`.
// How much it draws depends on the device (showcaseTier: a lighter tier on phones and weak devices,
// no auto-cycling or drift with reduced motion); without WebGPU or WebGL2 the promo video plays instead.
import type { StyleName } from '@casmo/tree.js';
import type { SpeciesName } from '@casmo/tree.js/species';
import { prefersReducedMotion, supports3D } from './browser';
import { editorForward } from './editor-forward';
import { featuredThumbnail } from './home-content';
import { browserStorage, linkStyle, startPage, type TreeSiteHandle } from './page';
import { rememberedStyle } from './remembered-style';
import { startAutoCycle, watchFirstInteraction, type AutoCycle } from './showcase-cycle';
import { SHOWCASE_START, showcaseTier, showcaseTreeHref, type ShowcaseTier } from './showcase-plan';
import type { Showcase, ShowcaseFound, ShowcaseTarget } from './showcase';
import { growthLabel, seasonLabel } from './viewer-state';
import './home.css';
import promoPoster from '../promo/showcase-poster.jpg';
import promoWebm from '../promo/showcase-loop.webm';
import promoMp4 from '../promo/showcase-loop.mp4';

/** The Showcase's part of the test handle. */
export interface ShowcaseHandle {
  /** 'unsupported': no WebGPU or WebGL2 (the promo video shows); 'error': the Showcase failed (so does it). */
  status: 'loading' | 'ready' | 'unsupported' | 'error';
  /** The Style the forest is drawn in. */
  readonly style: StyleName;
  /** Whether the forest still cycles through the Styles (false for good after the first interaction). */
  autoCycling: boolean;
  /** The tier drawn (ShowcaseTier.name). */
  tier: string;
  backend?: string;
  /** The forest's Growth and Season (the sliders), 0..1. */
  readonly growth: number;
  readonly season: number;
  /** Whether the camera still drifts by itself. */
  readonly drifting: boolean;
  /** Trees on show. */
  readonly trees: number;
  /** Shrubs on show (the Shrub Forest between the trees). */
  readonly shrubs: number;
  /** Trees on show that wear a Climber. */
  readonly dressed: number;
  /** The Species under the mouse (a riding Climber's own over its leaves and Strands), or null. */
  readonly highlighted: SpeciesName | null;
  error?: string;
  /** A point in the viewport (client CSS pixels) where a click hits a tree, with that tree's Species; null when none is found. */
  findTree(): Promise<ShowcaseFound | null>;
  /** As findTree, for a kind of plant: a tree's crown, the trunk of a tree that wears a Climber, a riding Climber, or a Shrub. */
  findPlant(kind: ShowcaseTarget): Promise<ShowcaseFound | null>;
}

export interface HomeHandle extends TreeSiteHandle {
  showcase: ShowcaseHandle;
}

/** Resolves after the page's load event and the next frame. */
function afterLoad(): Promise<void> {
  const loaded = document.readyState === 'complete' ? Promise.resolve() : new Promise<void>((resolve) => addEventListener('load', () => resolve(), { once: true }));
  return loaded.then(() => new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0))));
}

/** The tier for this device and the visitor's motion preference. */
function deviceTier(): ShowcaseTier {
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  return showcaseTier({
    width: innerWidth,
    height: innerHeight,
    cores: nav.hardwareConcurrency || undefined,
    memory: nav.deviceMemory,
    saveData: nav.connection?.saveData,
    reducedMotion: prefersReducedMotion(),
  });
}

/** The promo video (a silent loop; just its poster with reduced motion) in place of the live Showcase. */
function promoVideo(tier: ShowcaseTier): HTMLVideoElement {
  const video = document.createElement('video');
  video.className = 'showcase-promo';
  video.poster = promoPoster;
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.setAttribute('aria-label', 'tree.js promo: trees growing in every Style');
  // Reduced motion: the poster only (nothing is loaded or played).
  video.autoplay = tier.autoCycle;
  video.preload = tier.autoCycle ? 'auto' : 'none';
  for (const [src, type] of [
    [promoWebm, 'video/webm'],
    [promoMp4, 'video/mp4'],
  ] as const) {
    const source = document.createElement('source');
    source.src = src;
    source.type = type;
    video.append(source);
  }
  return video;
}

function startHome(tier: ShowcaseTier): void {
  const site = startPage('') as HomeHandle;
  const stage = document.getElementById('showcase-stage')!;
  const status = document.querySelector<HTMLElement>('.showcase-status')!;
  const strip = [...document.querySelectorAll<HTMLButtonElement>('.showcase-strip .strip-style')];
  const thumbs = [...document.querySelectorAll<HTMLImageElement>('.featured-species .card')].map((card) => ({ id: card.dataset.species!, img: card.querySelector('img')! }));

  let showcase: Showcase | null = null;
  let cycle: AutoCycle | null = null;
  /** The Style picked or cycled to (it may still be being built). */
  let target = site.style;
  /** What the sliders say; they work while the forest is still being built, too. */
  const time: { growth: number; season: number } = { ...SHOWCASE_START };

  const handle: ShowcaseHandle = {
    status: 'loading',
    get style() {
      return showcase?.style ?? target;
    },
    autoCycling: tier.autoCycle,
    tier: tier.name,
    get growth() {
      return time.growth;
    },
    get season() {
      return time.season;
    },
    get drifting() {
      return showcase?.drifting ?? false;
    },
    get trees() {
      return showcase?.trees ?? 0;
    },
    get highlighted() {
      return showcase?.highlighted ?? null;
    },
    get shrubs() {
      return showcase?.shrubs ?? 0;
    },
    get dressed() {
      return showcase?.dressed ?? 0;
    },
    findTree() {
      return handle.findPlant('tree');
    },
    async findPlant(kind) {
      const found = (await showcase?.findPlant(kind)) ?? null;
      if (!found || !showcase) return null;
      const rect = showcase.canvas.getBoundingClientRect();
      return { ...found, x: rect.left + found.x, y: rect.top + found.y };
    },
  };
  site.showcase = handle;

  const press = (style: StyleName) => {
    for (const button of strip) button.setAttribute('aria-pressed', String(button.dataset.style === style));
  };
  const showStyle = (style: StyleName) => {
    target = style;
    press(style);
    return showcase?.setStyle(style);
  };

  /** The visitor has taken over: no more auto-cycling or camera drift. */
  const stopCycling = () => {
    cycle?.stop();
    showcase?.stopDrift();
    handle.autoCycling = false;
  };
  const stopWatching = watchFirstInteraction(document, stopCycling);

  for (const button of strip) {
    button.addEventListener('click', () => {
      stopWatching();
      stopCycling();
      const style = button.dataset.style as StyleName;
      // The visitor's pick: remembered (an explicit ?style= always is) and carried by every link.
      site.style = rememberedStyle(`?style=${style}`, browserStorage());
      linkStyle(document, style);
      for (const { id, img } of thumbs) img.src = featuredThumbnail(id, style);
      void showStyle(style);
    });
  }
  for (const [name, label] of [
    ['growth', growthLabel],
    ['season', seasonLabel],
  ] as const) {
    const input = document.querySelector<HTMLInputElement>(`#showcase-${name}`)!;
    const output = document.querySelector<HTMLOutputElement>(`output[for="showcase-${name}"]`)!;
    const update = () => {
      output.textContent = label(time[name]);
      input.setAttribute('aria-valuetext', label(time[name]));
    };
    input.valueAsNumber = time[name];
    update();
    input.addEventListener('input', () => {
      time[name] = input.valueAsNumber;
      if (showcase) showcase[name] = time[name];
      update();
    });
  }
  for (const { id, img } of thumbs) img.src = featuredThumbnail(id, site.style);
  press(site.style);

  /** No live Showcase (no 3D, or it failed): the promo video takes the stage; the rest of the page works on. */
  const fallBack = (fallbackStatus: 'unsupported' | 'error', error?: string) => {
    stopWatching();
    Object.assign(handle, { status: fallbackStatus, autoCycling: false }, error !== undefined && { error });
    stage.replaceChildren(promoVideo(tier));
    status.textContent = 'The live Showcase needs a browser with WebGPU or WebGL2.';
    document.documentElement.classList.add('showcase-failed');
  };
  if (!supports3D()) return fallBack('unsupported');

  status.textContent = 'Growing the forest…';
  // Start once the page has loaded and painted, so the forest never competes with it.
  afterLoad()
    .then(() => import('./showcase'))
    .then(({ createShowcase }) =>
      createShowcase(stage, {
        style: target,
        tier,
        ...time,
        onOpen: (species) => location.assign(new URL(showcaseTreeHref(species, handle.style), location.href)),
      }),
    )
    .then(async (created) => {
      showcase = created;
      Object.assign(created, time); // the sliders may have moved meanwhile
      if (!handle.autoCycling) created.stopDrift();
      // A Style picked while the first forest grew.
      if (target !== created.style) await created.setStyle(target);
      Object.assign(handle, { status: 'ready', backend: created.backend });
      status.textContent = '';
      document.documentElement.classList.add('showcase-live');
      if (handle.autoCycling) cycle = startAutoCycle({ start: created.style, show: (style) => showStyle(style) });
    })
    .catch((error: unknown) => {
      console.error(error);
      fallBack('error', error instanceof Error ? error.message : String(error));
    });
}

const forward = editorForward(location.search, location.hash);
if (forward !== null) location.replace(new URL(forward, location.href));
else startHome(deviceTier());
