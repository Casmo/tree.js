// The Species gallery (docs/species/README.md, images by `npm run gallery`) and the README's Trees, Shrubs and
// Climbers sections: both must show every Species of the collection, so the owner can review each one's look.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as collection from '../../src/species';
import type { SpeciesDefinition } from '../../src/index';

const root = resolve(import.meta.dirname, '../..');
const galleryFile = resolve(root, 'docs/species/README.md');
const gallery = existsSync(galleryFile) ? readFileSync(galleryFile, 'utf8') : '';
const readme = readFileSync(resolve(root, 'README.md'), 'utf8');
// Climbers are drawn on the Tree Site's wall Demo Host (with its Attachment Points), as on their Catalogue cards.
const ALL_SPECIES = collection.SPECIES_NAMES;
const SPECIES_NAMES = ALL_SPECIES;
const { STYLE_NAMES: STYLES } = await import('../../src/styles/names');
const camelCase = (id: string) => id.replace(/-(\w)/g, (_, c: string) => c.toUpperCase());
const speciesOf = (id: string) => (collection as unknown as Record<string, SpeciesDefinition>)[camelCase(id)]!;

/** The gallery section of one Species: from its heading to the next. */
function section(markdown: string, name: string): string {
  const start = markdown.indexOf(`\n## ${name}\n`);
  if (start < 0) return '';
  const next = markdown.indexOf('\n## ', start + 1);
  return markdown.slice(start, next < 0 ? undefined : next);
}

/** Local link / image targets in a Markdown snippet (relative to the gallery page). */
const targets = (markdown: string) => [...markdown.matchAll(/\]\(([^)#\s]+)\)|src="([^"]+)"/g)].map((m) => m[1] ?? m[2]!);

describe('the Species gallery page', () => {
  it('lists all 37 Species, Climbers too', () => {
    expect(SPECIES_NAMES).toHaveLength(37);
    expect(gallery).toMatch(/^- \*\*Climber\*\*: .*\[Common Ivy\]\(#common-ivy\)/m);
    for (const id of SPECIES_NAMES) expect(section(gallery, speciesOf(id).name), id).not.toBe('');
  });

  for (const id of SPECIES_NAMES) {
    it(`${id}: an image per Style, a code example and a link to its JSON file`, () => {
      const species = speciesOf(id);
      const text = section(gallery, species.name);
      const files = targets(text).filter((t) => !t.startsWith('http'));
      for (const file of files) expect(existsSync(resolve(dirname(galleryFile), file)), `${id}: ${file} exists`).toBe(true);
      for (const style of STYLES) expect(files, `${id} summer in ${style}`).toContain(`images/${id}-${style}.jpg`);
      expect(files).toContain(`../../src/species/data/${species.habit}/${id}.json`);
      expect(text).toContain(`import { ${camelCase(id)} } from '@casmo/tree.js/species';`);
      expect(text).toMatch(new RegExp(`createPlant\\(\\w+\\.apply\\(${camelCase(id)}\\)`));
    });
  }

  it('shows the Species with seasonal Fruit with ripe Fruit and the deciduous broadleaves and Climbers in autumn, in every Style', () => {
    const climbers = ['boston-ivy', 'chinese-wisteria', 'clematis-montana', 'climbing-rose', 'virginia-creeper'];
    const fruitTrees = [...climbers, 'common-ivy', 'almond', 'apple', 'baobab', 'cherry', 'chestnut', 'hickory', 'mahogany', 'oak', 'olive', 'peach', 'pear', 'plum', 'red-oak', 'walnut', 'white-oak'];
    const autumn = [...climbers, 'almond', 'apple', 'ash', 'baobab', 'beech', 'birch', 'cherry', 'chestnut', 'elm', 'hickory', 'maple', 'oak', 'peach', 'pear', 'plum', 'red-oak', 'teak', 'walnut', 'white-oak'];
    for (const [ids, extra] of [[fruitTrees, 'fruit'], [autumn, 'autumn']] as const) {
      for (const id of ids) {
        const files = targets(section(gallery, speciesOf(id).name));
        for (const style of STYLES) expect(files, `${id} ${extra} in ${style}`).toContain(`images/${id}-${style}-${extra}.jpg`);
      }
    }
  });

  it('tags the strong-Roots Species (oaks, chestnut, mahogany, teak, redwood, sequoia) with "Roots", and no other', () => {
    const strong = ['chestnut', 'mahogany', 'oak', 'red-oak', 'redwood', 'sequoia', 'teak', 'white-oak'];
    for (const id of SPECIES_NAMES) {
      const name = speciesOf(id).name;
      const traits = section(gallery, name).split('\n').find((line) => line.startsWith(`\`${camelCase(id)}\` · `)) ?? '';
      expect(traits, id).not.toBe('');
      expect(traits.split(' · ').includes('Roots'), `${id}: ${traits}`).toBe(strong.includes(id));
    }
  });

  it('keeps every gallery image small (compressed, modest resolution)', () => {
    for (const file of targets(gallery).filter((t) => t.startsWith('images/'))) {
      expect(statSync(resolve(dirname(galleryFile), file)).size, file).toBeLessThan(60_000);
    }
  });
});

describe("the README's Trees, Shrubs and Climbers sections", () => {
  const text = ['Trees', 'Shrubs', 'Climbers'].map((name) => section(readme, name)).join('\n');

  it('show the contact sheet and link to the gallery', () => {
    expect(section(readme, 'Trees')).toContain('](docs/species/contact-sheet.jpg)');
    expect(existsSync(resolve(root, 'docs/species/contact-sheet.jpg'))).toBe(true);
    expect(statSync(resolve(root, 'docs/species/contact-sheet.jpg')).size).toBeLessThan(600_000);
    expect(section(readme, 'Trees')).toContain('](docs/species/README.md)');
  });

  it('list all 37 Species', () => {
    // In a list, a table or a code example.
    for (const id of ALL_SPECIES) expect(text, id).toMatch(new RegExp(`\\b${camelCase(id)}\\b`));
  });

  it('import Species from the species entry point', () => {
    expect(text).toContain("from '@casmo/tree.js/species'");
  });
});
