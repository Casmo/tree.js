// The Styles page (/styles/): a section per Style with a short explanation and a few Species drawn in
// it, each linking to its Species Page in that Style. Pure: prerendered into styles/index.html at build
// time (site/src/content-build.ts).
import { STYLE_NAMES, styleLabel, type StyleName } from '@casmo/tree.js';
import { SPECIES_BY_NAME, SPECIES_NAMES } from '@casmo/tree.js/species';
import { thumbnailPath } from './catalogue';

/** A Species shown in a Style section, with its thumbnail and Species Page link (relative to styles/). */
export interface StyleExample {
  id: string;
  name: string;
  scientificName: string;
  thumbnail: string;
  href: string;
}

/** One Style's section. */
export interface StyleSection {
  style: StyleName;
  label: string;
  summary: string;
  examples: StyleExample[];
}

/** What each Style is, and the Species (ids) that show it off. */
const GUIDE: Record<StyleName, { summary: string; examples: string[] }> = {
  'low-poly': {
    summary: 'Faceted, flat-shaded trees in solid colours, with clumps of leaves and needles. Light to draw and easy to read from afar: made for games and stylised scenes.',
    examples: ['oak', 'pine', 'apple', 'birch'],
  },
  stylized: {
    summary: 'Soft two-tone toon shading and round leaf puffs, with pink blossom in early spring. Friendly and clean, like a hand-drawn cartoon.',
    examples: ['cherry', 'spruce', 'maple', 'olive'],
  },
  realistic: {
    summary: 'Textured bark with a normal map and leaf cards per Leaf Type: lobed oak leaves, compound ash leaves, needles and scales. Real-world sizes for natural scenes.',
    examples: ['oak', 'douglas-fir', 'birch', 'walnut'],
  },
  painterly: {
    summary: 'Hand-painted: soft wrapped light, crowns of clumped Leaf Masses from a dark core to a sunlit edge, and painted bark. Made for top-down and tycoon cameras; ask for a Target Height of [2, 4] to keep trees small.',
    examples: ['beech', 'cedar', 'apple', 'baobab'],
  },
  whimsical: {
    summary: 'A Fantasy Style: every tree swirls as one Corkscrew, with crisp toon bands, round pom-pom puffs in candy colours and cream bark with a candy stripe. An Oak is still an Oak, just a lot happier.',
    examples: ['oak', 'juniper', 'cherry', 'maple'],
  },
  enchanted: {
    summary: 'A Fantasy Style: long, sinuous Snake trunks and boughs with deep blue-violet bark, sparse leaves and an Inner Glow that shines in the dark. Made for night scenes.',
    examples: ['birch', 'hemlock', 'olive', 'sequoia'],
  },
  'stylized-painterly': {
    summary: "Enchanted's sinuous shapes in Painterly's paint: snaking trunks and boughs drawn with painted light, painted bark and Leaf Masses in each Species' own colours, at real sizes.",
    examples: ['oak', 'redwood', 'plum', 'elm'],
  },
};

const SPECIES_BY_ID = new Map(SPECIES_NAMES.map((name) => [SPECIES_BY_NAME[name].id, SPECIES_BY_NAME[name]]));

/** The Styles page's sections, one per Style in the library's order. */
export function styleSections(): StyleSection[] {
  return STYLE_NAMES.map((style) => ({
    style,
    label: styleLabel(style),
    summary: GUIDE[style].summary,
    examples: GUIDE[style].examples.map((id) => {
      const species = SPECIES_BY_ID.get(id);
      if (!species) throw new Error(`Styles page: unknown Species "${id}".`);
      return {
        id,
        name: species.name,
        scientificName: species.scientificName ?? '',
        thumbnail: `../plants/${thumbnailPath(id, style)}`,
        href: `../plants/${id}/?style=${style}`,
      };
    }),
  }));
}

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * The sections' markup: a `section.style-section#<style>` per Style with its heading, explanation and a
 * card grid like the Catalogue's. The links name their Style explicitly, so they carry no `data-site-link`
 * (which would swap in the remembered Style).
 */
export function renderStyleSections(sections: readonly StyleSection[] = styleSections()): string {
  return sections
    .map(({ style, label, summary, examples }, sectionIndex) =>
      [
        `<section class="style-section" id="${style}" data-style="${style}" aria-labelledby="style-${style}">`,
        `<h2 id="style-${style}">${escape(label)}</h2>`,
        `<p class="style-summary">${escape(summary)}</p>`,
        `<ul class="card-grid style-examples" aria-label="${escape(label)} examples">`,
        ...examples.map((example) =>
          [
            `<li class="card" data-species="${escape(example.id)}">`,
            `<a class="card-link" href="${escape(example.href)}">`,
            `<img class="card-thumb" src="${escape(example.thumbnail)}" alt="" width="400" height="400" decoding="async"${sectionIndex < 2 ? '' : ' loading="lazy"'} />`,
            `<span class="card-name">${escape(example.name)}</span>`,
            `<span class="card-scientific">${escape(example.scientificName)}</span>`,
            '</a>',
            '</li>',
          ].join(''),
        ),
        '</ul>',
        '</section>',
      ].join(''),
    )
    .join('');
}
