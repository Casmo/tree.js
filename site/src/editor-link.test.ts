import { describe, expect, it } from 'vitest';
import { editorLink, isEditorShortcut } from './editor-link';
import { parseViewerState } from './viewer-state';

const oak = { species: 'oak', style: 'realistic', seed: 1, growth: 1, season: 0.37 } as const;

describe('the link that opens a Species in the Tree Editor', () => {
  it('starts the Tree Editor on the Species and Style with the same Seed, Growth and Season', () => {
    expect(editorLink(oak, '../../')).toBe('../../editor/?start=oak/realistic&seed=1&growth=1&season=0.37');
  });

  it('keeps slider values short: at most 3 decimals', () => {
    expect(editorLink({ ...oak, growth: 0.1 + 0.2, season: 2 / 3 }, '../')).toBe('../editor/?start=oak/realistic&seed=1&growth=0.3&season=0.667');
  });

  it('leaves Time of Day, Wind, Fruit and Snow Cover behind', () => {
    const state = parseViewerState('?style=low-poly&seed=42&growth=0.5&season=0.8&time=20&wind=0&fruit=0&snow=0.6', { species: 'apple', style: 'realistic' });
    expect(editorLink(state, './')).toBe('./editor/?start=apple/low-poly&seed=42&growth=0.5&season=0.8');
  });
});

describe('the E key that opens the Tree Editor', () => {
  const key = (key: string, target: object = { tagName: 'BODY' }, extra: object = {}) => ({ key, target, ...extra });

  it('opens on E or e anywhere on the page, including the Viewer controls', () => {
    expect(isEditorShortcut(key('e'))).toBe(true);
    expect(isEditorShortcut(key('E'))).toBe(true);
    expect(isEditorShortcut(key('e', { tagName: 'INPUT', type: 'range' }))).toBe(true);
    expect(isEditorShortcut(key('e', { tagName: 'BUTTON' }))).toBe(true);
  });

  it('does nothing while typing in a text field', () => {
    expect(isEditorShortcut(key('e', { tagName: 'INPUT', type: 'text' }))).toBe(false);
    expect(isEditorShortcut(key('e', { tagName: 'INPUT', type: 'search' }))).toBe(false);
    expect(isEditorShortcut(key('e', { tagName: 'TEXTAREA' }))).toBe(false);
    expect(isEditorShortcut(key('e', { tagName: 'DIV', isContentEditable: true }))).toBe(false);
  });

  it('leaves other keys and browser shortcuts alone', () => {
    expect(isEditorShortcut(key('r'))).toBe(false);
    expect(isEditorShortcut(key('e', undefined, { ctrlKey: true }))).toBe(false);
    expect(isEditorShortcut(key('e', undefined, { metaKey: true }))).toBe(false);
    expect(isEditorShortcut(key('e', undefined, { altKey: true }))).toBe(false);
    expect(isEditorShortcut(key('e', undefined, { repeat: true }))).toBe(false);
    expect(isEditorShortcut(key('e', undefined, { defaultPrevented: true }))).toBe(false);
  });
});
