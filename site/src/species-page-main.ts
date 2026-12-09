// A Species Page (/plants/<species-id>/), prerendered in the default Style: starts the Viewer in
// #species-stage (state from the URL, else the remembered Style), shows the snippet (and the fallback
// image) for the Viewer's Style and Seed and wires the snippet's copy button.
import { styleLabel, type Habit, type StyleName } from '@casmo/tree.js';
import type { SpeciesName } from '@casmo/tree.js/species';
import { editorLink, isEditorShortcut } from './editor-link';
import { startPage, type TreeSiteHandle } from './page';
import { parseSpeciesName, SPECIES_PAGE_SEED, speciesImagePath, speciesSnippet, type SpeciesShown } from './species-page';
import { startSpeciesViewer } from './species-viewer';
import { VIEWER_DEFAULTS } from './viewer-state';

export interface SpeciesPageHandle extends TreeSiteHandle {
  /** The Species id, e.g. 'oak'. */
  species: SpeciesName;
  /** The Seed the snippet creates. */
  seed: number;
}

const main = document.getElementById('main')!;
const species = parseSpeciesName(main.dataset.species);
const name = main.querySelector('h1')!.textContent!;
const image = main.querySelector<HTMLImageElement>('.species-image')!;
const code = main.querySelector<HTMLElement>('.species-snippet code')!;
const copy = main.querySelector<HTMLButtonElement>('.snippet-copy')!;
const copyStatus = main.querySelector<HTMLElement>('.snippet-status')!;
const editorButton = main.querySelector<HTMLAnchorElement>('.species-editor')!;
const viewerBox = main.querySelector<HTMLElement>('.species-viewer')!;
const habit = (viewerBox.dataset.habit ?? 'tree') as Habit;

const site = startPage('plants');
const handle = Object.assign(site, { species, seed: SPECIES_PAGE_SEED }) as SpeciesPageHandle;

/** Shows the image (when not live) and the snippet for this Style and Seed, and reports them on the handle. */
export function showSpecies({ style, seed }: { style: StyleName; seed: number }): void {
  const shown: SpeciesShown = { species, habit, style, seed };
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

// "Open in Editor" (the button and the E key): the Tree Editor, same tab, with what the Viewer shows now.
const editorHref = () => editorLink(handle.viewer?.state ?? { ...VIEWER_DEFAULTS, species, style: handle.style, seed: handle.seed }, '../../');
const refreshEditorButton = () => editorButton.setAttribute('href', editorHref());
// Growth and Season change without telling the page, so the link catches up whenever it is about to be used.
for (const type of ['pointerenter', 'focus', 'click']) editorButton.addEventListener(type, refreshEditorButton);
document.addEventListener('keydown', (event) => {
  if (!isEditorShortcut(event)) return;
  event.preventDefault();
  location.assign(editorHref());
});

const stage = document.getElementById('species-stage')!;
void startSpeciesViewer({
  species,
  style: handle.style,
  stage,
  controlsParent: viewerBox,
  habit,
  fruit: viewerBox.dataset.fruit === 'true',
  flowers: viewerBox.dataset.flowers === 'true',
  handle,
  onShow: showSpecies,
});
