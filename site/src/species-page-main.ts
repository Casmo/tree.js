// A Species Page (/trees/<species-id>/), prerendered in the default Style: shows the image and the
// code snippet in the remembered Style (or ?style=) and wires the snippet's copy button. The Viewer
// (#174) mounts in #species-stage and calls `showSpecies()` whenever its Style or Seed changes.
import { styleLabel, type StyleName } from '@casmo/tree.js';
import { startPage, type TreeSiteHandle } from './page';
import { SPECIES_PAGE_SEED, speciesImagePath, speciesSnippet, type SpeciesShown } from './species-page';

export interface SpeciesPageHandle extends TreeSiteHandle {
  /** The Species id, e.g. 'oak'. */
  species: string;
  /** The Seed the snippet creates. */
  seed: number;
}

const main = document.getElementById('main')!;
const species = main.dataset.species!;
const name = main.querySelector('h1')!.textContent!;
const image = main.querySelector<HTMLImageElement>('.species-image')!;
const code = main.querySelector<HTMLElement>('.species-snippet code')!;
const copy = main.querySelector<HTMLButtonElement>('.snippet-copy')!;
const copyStatus = main.querySelector<HTMLElement>('.snippet-status')!;

const site = startPage('trees');
const handle = Object.assign(site, { species, seed: SPECIES_PAGE_SEED }) as SpeciesPageHandle;

/** Shows the image (when not live) and the snippet for this Style and Seed, and reports them on the handle. */
export function showSpecies({ style, seed }: { style: StyleName; seed: number }): void {
  const shown: SpeciesShown = { species, style, seed };
  image.src = speciesImagePath(species, style);
  image.alt = `${name} in the ${styleLabel(style)} Style`;
  code.textContent = speciesSnippet(shown);
  Object.assign(handle, { style, seed });
}

let reset: ReturnType<typeof setTimeout> | undefined;
copy.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(code.textContent ?? '');
    copyStatus.textContent = 'Copied';
  } catch {
    // No clipboard access: select the code so the visitor can copy it themselves.
    getSelection()?.selectAllChildren(code);
    copyStatus.textContent = 'Selected: press Ctrl+C to copy';
  }
  clearTimeout(reset);
  reset = setTimeout(() => (copyStatus.textContent = ''), 2500);
});

showSpecies({ style: handle.style, seed: handle.seed });
