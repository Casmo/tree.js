// The home page's prerendered parts (filled in at build time by site/src/content-build.ts): the
// Showcase's Style strip, the Style links and the featured Species below the Showcase. Pure, and
// light enough for the browser too (the page swaps the featured thumbnails to the chosen Style).
import { STYLE_NAMES, styleLabel, type StyleName } from '@casmo/tree.js';
import { SPECIES_BY_NAME, SPECIES_NAMES } from '@casmo/tree.js/species';
import { thumbnailPath } from './catalogue';
import { DEFAULT_STYLE } from './remembered-style';

/** A featured Species card (links relative to the home page; the page adds ?style=). */
export interface FeaturedSpecies {
  id: string;
  name: string;
  scientificName: string;
  href: string;
  thumbnail: string;
}

const FEATURED = ['oak', 'douglas-fir', 'cherry', 'baobab', 'birch', 'sequoia'];

/** A featured Species' thumbnail in a Style (relative to the home page). */
export function featuredThumbnail(id: string, style: StyleName): string {
  return `plants/${thumbnailPath(id, style)}`;
}

/** The featured Species, in the default Style. */
export function featuredSpecies(): FeaturedSpecies[] {
  return FEATURED.map((id) => {
    const species = SPECIES_NAMES.map((name) => SPECIES_BY_NAME[name]).find((s) => s.id === id);
    if (!species) throw new Error(`Home page: unknown featured Species "${id}".`);
    return { id, name: species.name, scientificName: species.scientificName ?? '', href: `plants/${id}/`, thumbnail: featuredThumbnail(id, DEFAULT_STYLE) };
  });
}

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function showcaseStrip(): string {
  return STYLE_NAMES.map(
    (style) => `<button type="button" class="strip-style" data-style="${style}" aria-pressed="${style === DEFAULT_STYLE}">${escape(styleLabel(style))}</button>`,
  ).join('');
}

function styleLinks(): string {
  return STYLE_NAMES.map((style) => `<li><a href="styles/#${style}" data-site-link>${escape(styleLabel(style))}</a></li>`).join('');
}

function featuredCards(): string {
  return featuredSpecies()
    .map((species) =>
      [
        `<li class="card" data-species="${species.id}">`,
        `<a class="card-link" href="${species.href}" data-site-link>`,
        `<img class="card-thumb" src="${species.thumbnail}" alt="" width="400" height="400" decoding="async" loading="lazy" />`,
        `<span class="card-name">${escape(species.name)}</span>`,
        `<span class="card-scientific">${escape(species.scientificName)}</span>`,
        '</a>',
        '</li>',
      ].join(''),
    )
    .join('');
}

/** The home page with `<!-- showcase-strip -->`, `<!-- style-links -->` and `<!-- featured-species -->` filled in. */
export function prerenderHome(html: string): string {
  return html
    .replace('<!-- showcase-strip -->', showcaseStrip)
    .replace('<!-- style-links -->', styleLinks)
    .replace('<!-- featured-species -->', featuredCards);
}
