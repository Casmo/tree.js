// The Catalogue page (/plants/): wires the prerendered filters to the cards. Every change re-renders
// the cards, writes the filters to the URL (replaceState) and, for the Style, updates the remembered
// Style and the Style carried by the site's links.
import { LEAF_TYPES, type LeafType, type StyleName } from '@casmo/tree.js';
import { catalogue, catalogueHabits, filtersFromSearch, filtersToSearch, type CatalogueFilters, type CatalogueHabit, type CatalogueSpecies } from './catalogue';
import { renderGroups } from './catalogue-view';
import { browserStorage, linkStyle, startPage, type TreeSiteHandle } from './page';
import { rememberedStyle } from './remembered-style';

export interface CatalogueHandle extends TreeSiteHandle {
  /** The current filters (also in the URL). */
  filters: CatalogueFilters;
  /** Ids of the visible Species, in display order. */
  visible: string[];
}

const handle = startPage('plants') as CatalogueHandle;
const list = JSON.parse(document.getElementById('catalogue-species')!.textContent!) as CatalogueSpecies[];
const form = document.getElementById('catalogue-filters') as HTMLFormElement;
const search = document.getElementById('catalogue-search') as HTMLInputElement;
const styleSelect = document.getElementById('catalogue-style') as HTMLSelectElement;
const habitChips = [...form.querySelectorAll<HTMLButtonElement>('[data-habit]')];
const leafChips = [...form.querySelectorAll<HTMLButtonElement>('[data-leaf]')];
const fruitChip = form.querySelector<HTMLButtonElement>('[data-fruit]')!;
const results = document.getElementById('catalogue-results')!;
const empty = document.getElementById('catalogue-empty')!;
const count = document.getElementById('catalogue-count')!;
const toggle = document.querySelector<HTMLButtonElement>('.filters-toggle')!;

let filters = filtersFromSearch(location.search, handle.style);

/** Shows the filters in the controls. */
function showFilters(): void {
  search.value = filters.query;
  styleSelect.value = filters.style;
  for (const chip of habitChips) chip.setAttribute('aria-pressed', String(filters.habits.includes(chip.dataset.habit as CatalogueHabit)));
  for (const chip of leafChips) chip.setAttribute('aria-pressed', String(filters.leafTypes.includes(chip.dataset.leaf as LeafType)));
  fruitChip.setAttribute('aria-pressed', String(filters.bearsFruit));
}

/** Renders the cards for the current filters. */
function render(): void {
  const groups = catalogue(list, filters);
  const visible = groups.flatMap((group) => group.cards.map((card) => card.id));
  results.innerHTML = renderGroups(groups);
  results.hidden = visible.length === 0;
  empty.hidden = visible.length > 0;
  count.textContent = visible.length === 1 ? '1 plant' : `${visible.length} plants`;
  const narrowed = filters.habits.length + filters.leafTypes.length + (filters.bearsFruit ? 1 : 0) + (filters.query.trim() ? 1 : 0);
  toggle.textContent = narrowed > 0 ? `Filters (${narrowed})` : 'Filters';
  Object.assign(handle, { filters, visible });
}

/** Applies new filters: cards, URL, remembered Style and links. */
function update(next: Partial<CatalogueFilters>): void {
  filters = { ...filters, ...next };
  history.replaceState(history.state, '', filtersToSearch(filters) + location.hash);
  if (next.style !== undefined) {
    handle.style = rememberedStyle(location.search, browserStorage());
    linkStyle(document, handle.style);
  }
  render();
}

function reset(): void {
  filters = { ...filters, habits: [], leafTypes: [], bearsFruit: false, query: '' };
  showFilters();
  update({});
}

const HABIT_ORDER = catalogueHabits(list).map(({ habit }) => habit);
for (const chip of habitChips) {
  chip.addEventListener('click', () => {
    const habit = chip.dataset.habit as CatalogueHabit;
    const on = !filters.habits.includes(habit);
    update({ habits: HABIT_ORDER.filter((h) => (h === habit ? on : filters.habits.includes(h))) });
    chip.setAttribute('aria-pressed', String(on));
  });
}
for (const chip of leafChips) {
  chip.addEventListener('click', () => {
    const type = chip.dataset.leaf as LeafType;
    const on = !filters.leafTypes.includes(type);
    update({ leafTypes: LEAF_TYPES.filter((t) => (t === type ? on : filters.leafTypes.includes(t))) });
    chip.setAttribute('aria-pressed', String(on));
  });
}
fruitChip.addEventListener('click', () => {
  update({ bearsFruit: !filters.bearsFruit });
  fruitChip.setAttribute('aria-pressed', String(filters.bearsFruit));
});
search.addEventListener('input', () => update({ query: search.value }));
styleSelect.addEventListener('change', () => update({ style: styleSelect.value as StyleName }));
form.addEventListener('submit', (event) => event.preventDefault());
for (const button of document.querySelectorAll<HTMLButtonElement>('.filters-reset, .empty-reset')) button.addEventListener('click', reset);

// Small screens: the filters live in a sheet opened by the Filters button.
const setSheet = (open: boolean) => {
  toggle.setAttribute('aria-expanded', String(open));
  document.documentElement.classList.toggle('sheet-open', open);
};
toggle.addEventListener('click', () => {
  setSheet(true);
  search.focus();
});
form.querySelector('.filters-done')!.addEventListener('click', () => {
  setSheet(false);
  toggle.focus();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
    setSheet(false);
    toggle.focus();
  }
});

showFilters();
// The URL's Style (or the remembered one) wins over the prerendered default; write back a normalised URL.
update({ style: filters.style });
