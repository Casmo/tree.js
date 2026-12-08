// The Catalogue's markup, as HTML strings: the cards (prerendered into plants/index.html at build time,
// re-rendered by trees-page.ts whenever the filters change) and the filter controls. Pure.
import { LEAF_TYPES, STYLE_NAMES, styleLabel, type LeafType, type StyleName } from '@casmo/tree.js';
import type { CatalogueCard, CatalogueGroup } from './catalogue';

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const LEAF_LABELS: Record<LeafType, string> = {
  broad: 'Broad',
  lobed: 'Lobed',
  palmate: 'Palmate',
  compound: 'Compound',
  needle: 'Needle',
  scale: 'Scale',
};

/** Display label of a Leaf Type, e.g. 'Needle'. */
export const leafTypeLabel = (type: LeafType) => LEAF_LABELS[type];

/** How many cards load their thumbnail straight away; the rest load lazily as they scroll into view. */
const EAGER_CARDS = 8;

/**
 * One card: `li.card[data-species]` holding the link to the Species Page (thumbnail, English and
 * Scientific Name) its tags and an "Open in Editor" link (`.card-editor`, outside the Species Page link) in `.card-actions`.
 */
export function renderCard(card: CatalogueCard, index = 0): string {
  const tags = [`${leafTypeLabel(card.leafType)} leaves`, card.fruit ? 'Fruit' : ''].filter(Boolean);
  return [
    `<li class="card" data-species="${escape(card.id)}">`,
    `<a class="card-link" href="${escape(card.href)}" data-site-link>`,
    `<img class="card-thumb" src="${escape(card.thumbnail)}" alt="" width="400" height="400" decoding="async"${index < EAGER_CARDS ? '' : ' loading="lazy"'} />`,
    `<span class="card-name">${escape(card.name)}</span>`,
    `<span class="card-scientific">${escape(card.scientificName)}</span>`,
    '</a>',
    '<div class="card-actions">',
    `<ul class="card-tags">${tags.map((tag) => `<li>${tag}</li>`).join('')}</ul>`,
    `<a class="card-editor" href="${escape(card.editorHref)}" aria-label="Open in Editor: ${escape(card.name)}">Open in Editor</a>`,
    '</div>',
    '</li>',
  ].join('');
}

/** The visible groups: a `section.catalogue-group[data-form]` per Form with a heading and its card grid. */
export function renderGroups(groups: readonly CatalogueGroup[]): string {
  let index = 0;
  return groups
    .map(({ form, label, cards }) =>
      [
        `<section class="catalogue-group" data-form="${form}" aria-labelledby="group-${form}">`,
        `<h2 id="group-${form}">${label} <span class="group-count">${cards.length}</span></h2>`,
        `<ul class="card-grid">${cards.map((card) => renderCard(card, index++)).join('')}</ul>`,
        '</section>',
      ].join(''),
    )
    .join('');
}

/** The filter controls: name search, Leaf Type and Fruit chips (toggle buttons), and the Style. */
export function renderFilters(style: StyleName): string {
  const chip = (label: string, attrs: string) => `<button type="button" class="chip" aria-pressed="false" ${attrs}>${label}</button>`;
  return [
    '<div class="filter filter-search"><label for="catalogue-search">Search by name</label>',
    '<input id="catalogue-search" type="search" name="q" placeholder="Name or Scientific Name" autocomplete="off" /></div>',
    '<fieldset class="filter"><legend>Leaf Type</legend><div class="chips">',
    ...LEAF_TYPES.map((type) => chip(leafTypeLabel(type), `data-leaf="${type}"`)),
    '</div></fieldset>',
    `<fieldset class="filter"><legend>Fruit</legend><div class="chips">${chip('Bears Fruit', 'data-fruit')}</div></fieldset>`,
    '<div class="filter"><label for="catalogue-style">Style</label><select id="catalogue-style" name="style">',
    ...STYLE_NAMES.map((name) => `<option value="${name}"${name === style ? ' selected' : ''}>${styleLabel(name)}</option>`),
    '</select></div>',
  ].join('');
}
