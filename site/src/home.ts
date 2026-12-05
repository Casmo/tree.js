// Home page: forwards old Tree Editor links (/?start=…) to editor/, otherwise boots the page and its
// Showcase: the live grove, the Style strip over it (auto-cycling until the first interaction) and
// click-through to Species Pages. Test handle: `window.treeSite.showcase`.
import type { StyleName } from '@casmo/tree.js';
import { editorForward } from './editor-forward';
import { featuredThumbnail } from './home-content';
import { browserStorage, linkStyle, startPage, type TreeSiteHandle } from './page';
import { rememberedStyle } from './remembered-style';
import { startAutoCycle, watchFirstInteraction, type AutoCycle } from './showcase-cycle';
import { FULL_TIER, showcaseTreeHref, type ShowcaseTier } from './showcase-plan';
import type { Showcase } from './showcase';
import './home.css';

/** The Showcase's part of the test handle. */
export interface ShowcaseHandle {
  status: 'loading' | 'ready' | 'error';
  /** The Style the forest is drawn in. */
  readonly style: StyleName;
  /** Whether the forest still cycles through the Styles (false for good after the first interaction). */
  autoCycling: boolean;
  /** The tier drawn (ShowcaseTier.name). */
  tier: string;
  backend?: string;
  /** Trees on show. */
  readonly trees: number;
  /** The Species of the Highlighted (hovered) tree, or null. */
  readonly hovered: string | null;
  error?: string;
  /** A point in the viewport (client CSS pixels) where a click hits a tree, with that tree's Species; null when none is found. */
  findTree(): Promise<{ x: number; y: number; species: string } | null>;
}

export interface HomeHandle extends TreeSiteHandle {
  showcase: ShowcaseHandle;
}

/** Resolves after the page's load event and the next frame. */
function afterLoad(): Promise<void> {
  const loaded = document.readyState === 'complete' ? Promise.resolve() : new Promise<void>((resolve) => addEventListener('load', () => resolve(), { once: true }));
  return loaded.then(() => new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0))));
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

  const handle: ShowcaseHandle = {
    status: 'loading',
    get style() {
      return showcase?.style ?? target;
    },
    autoCycling: tier.autoCycle,
    tier: tier.name,
    get trees() {
      return showcase?.trees ?? 0;
    },
    get hovered() {
      return showcase?.hovered ?? null;
    },
    async findTree() {
      const found = (await showcase?.findTree()) ?? null;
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
  for (const { id, img } of thumbs) img.src = featuredThumbnail(id, site.style);
  press(site.style);

  status.textContent = 'Growing the forest…';
  // The forest grows on the main thread: start once the page has loaded and painted.
  afterLoad()
    .then(() => import('./showcase'))
    .then(({ createShowcase }) =>
      createShowcase(stage, {
        style: target,
        tier,
        onOpen: (species) => location.assign(new URL(showcaseTreeHref(species, handle.style), location.href)),
      }),
    )
    .then(async (created) => {
      showcase = created;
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
      stopWatching();
      Object.assign(handle, { status: 'error', autoCycling: false, error: error instanceof Error ? error.message : String(error) });
      status.textContent = 'The live Showcase needs a browser with WebGPU or WebGL2.';
      document.documentElement.classList.add('showcase-failed');
    });
}

const forward = editorForward(location.search, location.hash);
if (forward !== null) location.replace(new URL(forward, location.href));
else startHome(FULL_TIER);
