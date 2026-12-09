import { readFileSync } from 'node:fs';
import { SPECIES_NAMES } from '@casmo/tree.js/species';
import { describe, expect, it } from 'vitest';
import { featuredSpecies, featuredThumbnail, prerenderHome } from './home-content';

const TEMPLATE = '<div><!-- showcase-strip --></div><ul><!-- style-links --></ul><ul><!-- featured-species --></ul>';

describe('the home page content', () => {
  it('counts every Species of every Habit, and invites a click on any plant in the Showcase', () => {
    const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const counts = [...page.matchAll(/(\d+) Species/g)].map((m) => Number(m[1]));
    expect(counts.length).toBeGreaterThanOrEqual(3);
    expect(new Set(counts)).toEqual(new Set([SPECIES_NAMES.length]));
    expect(page).toContain('trees, climbers and shrubs');
    expect(page).toContain('click a plant to meet its Species');
  });

  it('features a handful of Species, linking to their Species Pages', () => {
    const featured = featuredSpecies();
    expect(featured.length).toBeGreaterThanOrEqual(4);
    expect(featured[0]).toEqual({ id: 'oak', name: 'Oak', scientificName: 'Quercus robur', href: 'plants/oak/', thumbnail: 'plants/thumbnails/oak-realistic.jpg' });
  });

  it('swaps a featured thumbnail to another Style', () => {
    expect(featuredThumbnail('birch', 'painterly')).toBe('plants/thumbnails/birch-painterly.jpg');
  });

  it('prerenders the Showcase Style strip as one toggle button per Style, Realistic pressed', () => {
    const html = prerenderHome(TEMPLATE);
    const buttons = [...html.matchAll(/<button[^>]*data-style="([^"]+)"[^>]*aria-pressed="(true|false)"[^>]*>([^<]+)<\/button>/g)];
    expect(buttons.map((b) => b[1])).toEqual(['low-poly', 'stylized', 'realistic', 'painterly', 'whimsical', 'enchanted', 'stylized-painterly']);
    expect(buttons.map((b) => b[3])).toEqual(['Low-poly', 'Stylized', 'Realistic', 'Painterly', 'Whimsical', 'Enchanted', 'Stylized Painterly']);
    expect(buttons.filter((b) => b[2] === 'true').map((b) => b[1])).toEqual(['realistic']);
  });

  it('prerenders the Style links (to their section on the Styles page) and the featured cards, as Tree Site links', () => {
    const html = prerenderHome(TEMPLATE);
    expect(html).toContain('<a href="styles/#whimsical" data-site-link>Whimsical</a>');
    expect(html).toContain('<a class="card-link" href="plants/oak/" data-site-link>');
    expect(html).toContain('src="plants/thumbnails/oak-realistic.jpg"');
    expect(html).not.toContain('<!--');
  });
});
