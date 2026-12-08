import { STYLE_NAMES } from '@casmo/tree.js';
import { SPECIES_BY_NAME, SPECIES_NAMES } from '@casmo/tree.js/species';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { renderStyleSections, styleSections } from './styles-guide';

const repoRoot = resolve(import.meta.dirname, '../..');
const SPECIES_IDS = SPECIES_NAMES.map((name) => SPECIES_BY_NAME[name].id);

describe('the Styles page', () => {
  it('has one section per Style, in the library order, each with its label and an explanation', () => {
    const sections = styleSections();
    expect(sections.map((section) => section.style)).toEqual(['low-poly', 'stylized', 'realistic', 'painterly', 'whimsical', 'enchanted', 'stylized-painterly']);
    expect(sections.map((section) => section.label)).toEqual(['Low-poly', 'Stylized', 'Realistic', 'Painterly', 'Whimsical', 'Enchanted', 'Stylized Painterly']);
    for (const section of sections) expect(section.summary.length).toBeGreaterThan(60);
  });

  it('shows several Species in each Style, linking to their Species Page in that Style', () => {
    const lowPoly = styleSections()[0]!;
    expect(lowPoly.examples[0]).toEqual({
      id: 'oak',
      name: 'Oak',
      scientificName: 'Quercus robur',
      thumbnail: '../plants/thumbnails/oak-low-poly.jpg',
      href: '../plants/oak/?style=low-poly',
    });
    for (const section of styleSections()) {
      expect(section.examples.length).toBeGreaterThanOrEqual(3);
      expect(new Set(section.examples.map((example) => example.id)).size).toBe(section.examples.length);
      for (const example of section.examples) {
        expect(SPECIES_IDS).toContain(example.id);
        expect(example.href).toBe(`../plants/${example.id}/?style=${section.style}`);
        expect(existsSync(resolve(repoRoot, `docs/species/images/${example.id}-${section.style}.jpg`))).toBe(true);
      }
    }
  });

  it('renders a labelled section per Style with its example cards (links keep their own Style)', () => {
    const html = renderStyleSections();
    for (const style of STYLE_NAMES) expect(html).toContain(`<section class="style-section" id="${style}" data-style="${style}" aria-labelledby="style-${style}">`);
    expect(html).toContain('<h2 id="style-stylized-painterly">Stylized Painterly</h2>');
    expect(html).toContain('<a class="card-link" href="../plants/oak/?style=low-poly">');
    expect(html).toContain('src="../plants/thumbnails/oak-low-poly.jpg" alt=""');
    expect(html).not.toContain('data-site-link');
  });
});
